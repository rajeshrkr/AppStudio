'use strict';
/**
 * API Tester (Studio page, like Postman): sends one HTTP request from the Studio server and returns what came back.
 * Admin and Project Manager only (routes). Nothing is stored; the audit log gets the method, host, path, status and
 * time - never the query, headers or body (they may hold keys and personal data).
 *
 * Node's own http / https: per-request timeout, self-signed certificates on request, redirects followed by hand
 * (at most 5, the method becomes GET after 301/302/303 as browsers do), gzip / deflate / br decoded,
 * response read up to MAX_RESPONSE_BYTES.
 */
const http = require('http');
const https = require('https');
const zlib = require('zlib');

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
// Set by the transport, never by the user.
const BLOCKED_HEADERS = new Set(['host', 'content-length', 'connection', 'transfer-encoding', 'keep-alive', 'upgrade', 'proxy-connection', 'te', 'trailer']);
const TEXT_TYPES = /^(text\/|application\/(json|xml|javascript|x-www-form-urlencoded|problem\+json|ld\+json|soap\+xml|graphql)|[^;]*\+(json|xml))/i;

class ApiTesterError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

/** Checks the address: http(s) only, with a host. */
function parseUrl(text) {
  let url;
  try {
    url = new URL(String(text || '').trim());
  } catch {
    throw new ApiTesterError('Enter a full address, e.g. https://api.example.com/orders?id=1', 'BAD_URL');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new ApiTesterError('Only http:// and https:// addresses can be called.', 'BAD_URL');
  if (!url.hostname) throw new ApiTesterError('The address has no host.', 'BAD_URL');
  if (url.username || url.password) throw new ApiTesterError('Put the user name and password in Auth (Basic), not in the address.', 'BAD_URL');
  return url;
}

/** Headers as an object; empty names skipped; transport headers refused. */
function buildHeaders(list) {
  const out = {};
  (list || []).forEach(({ key, value }) => {
    const name = String(key || '').trim();
    if (!name) return;
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) throw new ApiTesterError(`"${name}" is not a valid header name.`, 'BAD_HEADER');
    if (BLOCKED_HEADERS.has(name.toLowerCase())) throw new ApiTesterError(`The "${name}" header is set automatically.`, 'BAD_HEADER');
    const v = String(value ?? '');
    if (/[\r\n]/.test(v)) throw new ApiTesterError(`The "${name}" header value cannot contain line breaks.`, 'BAD_HEADER');
    const existing = Object.keys(out).find((k) => k.toLowerCase() === name.toLowerCase());
    if (existing) out[existing] = `${out[existing]}, ${v}`;
    else out[name] = v;
  });
  if (!Object.keys(out).some((k) => k.toLowerCase() === 'user-agent')) out['User-Agent'] = 'RNLCS-Studio-API-Tester/1.0';
  if (!Object.keys(out).some((k) => k.toLowerCase() === 'accept')) out.Accept = '*/*';
  if (!Object.keys(out).some((k) => k.toLowerCase() === 'accept-encoding')) out['Accept-Encoding'] = 'gzip, deflate, br';
  return out;
}

function decode(buffer, encoding) {
  const e = String(encoding || '').toLowerCase().trim();
  try {
    if (e === 'gzip' || e === 'x-gzip') return zlib.gunzipSync(buffer);
    if (e === 'deflate') return zlib.inflateSync(buffer);
    if (e === 'br') return zlib.brotliDecompressSync(buffer);
  } catch {
    return buffer; // show what arrived
  }
  return buffer;
}

/** One request/response without following redirects. */
function once({ url, method, headers, body, timeoutMs, allowSelfSigned }) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const started = process.hrtime.bigint();
    let firstByte = null;
    const req = lib.request(
      url,
      {
        method,
        headers: body != null ? { ...headers, 'Content-Length': Buffer.byteLength(body) } : headers,
        timeout: timeoutMs,
        ...(url.protocol === 'https:' ? { rejectUnauthorized: !allowSelfSigned } : {}),
        agent: false,
      },
      (res) => {
        firstByte = process.hrtime.bigint();
        const chunks = [];
        let size = 0;
        let truncated = false;
        res.on('data', (c) => {
          if (truncated) return;
          size += c.length;
          if (size > MAX_RESPONSE_BYTES) {
            truncated = true;
            chunks.push(c.subarray(0, c.length - (size - MAX_RESPONSE_BYTES)));
            res.destroy();
            return;
          }
          chunks.push(c);
        });
        const done = () =>
          resolve({
            status: res.statusCode,
            statusText: res.statusMessage || '',
            httpVersion: res.httpVersion,
            rawHeaders: res.rawHeaders,
            headers: res.headers,
            raw: Buffer.concat(chunks),
            wireBytes: Math.min(size, MAX_RESPONSE_BYTES),
            truncated,
            remoteAddress: res.socket && res.socket.remoteAddress,
            timeMs: Number(process.hrtime.bigint() - started) / 1e6,
            waitMs: Number(firstByte - started) / 1e6,
          });
        res.on('end', done);
        res.on('close', () => truncated && done());
        res.on('error', (e) => (truncated ? done() : reject(e)));
      },
    );
    req.on('timeout', () => req.destroy(new ApiTesterError(`No answer within ${Math.round(timeoutMs / 1000)} seconds.`, 'TIMEOUT')));
    req.on('error', reject);
    if (body != null && method !== 'GET' && method !== 'HEAD') req.write(body);
    req.end();
  });
}

const NET_ERRORS = {
  ENOTFOUND: 'The host name was not found (DNS). Check the address.',
  EAI_AGAIN: 'The host name could not be looked up right now (DNS).',
  ECONNREFUSED: 'The server refused the connection (nothing is listening on that port).',
  ECONNRESET: 'The server closed the connection.',
  EHOSTUNREACH: 'The host cannot be reached from the Studio server.',
  ENETUNREACH: 'The network cannot be reached from the Studio server.',
  ETIMEDOUT: 'The connection timed out.',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'The server uses a self-signed certificate. Switch on "Allow self-signed certificates" in Settings if you trust it.',
  SELF_SIGNED_CERT_IN_CHAIN: 'The certificate chain has a self-signed certificate. Switch on "Allow self-signed certificates" in Settings if you trust it.',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'The certificate could not be verified. Switch on "Allow self-signed certificates" in Settings if you trust it.',
  CERT_HAS_EXPIRED: 'The server certificate has expired.',
  ERR_TLS_CERT_ALTNAME_INVALID: 'The certificate does not match this host name.',
  EPROTO: 'TLS failed: is this an http:// server called with https://?',
};

/**
 * Sends the request. Input: { method, url, headers: [{ key, value }], body, timeoutSeconds, followRedirects,
 * allowSelfSigned }. Returns { ok: true, status, ..., body | bodyBase64 } or { ok: false, error, code, timeMs }.
 */
async function send(input) {
  const method = String(input.method || 'GET').toUpperCase();
  if (!METHODS.includes(method)) throw new ApiTesterError(`Method must be one of ${METHODS.join(', ')}.`, 'BAD_METHOD');
  let url = parseUrl(input.url);
  const headers = buildHeaders(input.headers);
  let body = input.body === undefined || input.body === null || input.body === '' || method === 'GET' || method === 'HEAD' ? null : String(input.body);
  const timeoutMs = Math.max(1, Math.min(120, Number(input.timeoutSeconds) || 30)) * 1000;
  const redirects = [];
  const started = Date.now();
  let currentMethod = method;
  try {
    for (;;) {
      const r = await once({ url, method: currentMethod, headers, body, timeoutMs, allowSelfSigned: input.allowSelfSigned === true });
      const location = r.headers.location;
      if (input.followRedirects !== false && [301, 302, 303, 307, 308].includes(r.status) && location && redirects.length < MAX_REDIRECTS) {
        const next = parseUrl(new URL(location, url).toString());
        redirects.push({ status: r.status, from: url.toString(), to: next.toString() });
        if (r.status === 303 || ((r.status === 301 || r.status === 302) && currentMethod === 'POST')) {
          currentMethod = 'GET';
          body = null;
        }
        // Credentials stay with the host they were meant for.
        if (next.host !== url.host) Object.keys(headers).filter((k) => ['authorization', 'cookie'].includes(k.toLowerCase())).forEach((k) => delete headers[k]);
        url = next;
        continue;
      }
      const data = decode(r.raw, r.headers['content-encoding']);
      const contentType = String(r.headers['content-type'] || '');
      const isText = !contentType || TEXT_TYPES.test(contentType) || /charset=/i.test(contentType);
      const headerList = [];
      for (let i = 0; i < r.rawHeaders.length; i += 2) headerList.push([r.rawHeaders[i], r.rawHeaders[i + 1]]);
      return {
        ok: true,
        status: r.status,
        statusText: r.statusText,
        httpVersion: r.httpVersion,
        finalUrl: url.toString(),
        method: currentMethod,
        redirects,
        remoteAddress: r.remoteAddress || null,
        timeMs: Math.round(Date.now() - started),
        waitMs: Math.round(r.waitMs),
        sizeBytes: data.length,
        wireBytes: r.wireBytes,
        truncated: r.truncated,
        contentType,
        headers: headerList,
        ...(isText ? { body: data.toString('utf8') } : { bodyBase64: data.toString('base64') }),
      };
    }
  } catch (e) {
    if (e instanceof ApiTesterError && e.code !== 'TIMEOUT') throw e;
    const code = e.code || 'ERROR';
    return { ok: false, code, error: NET_ERRORS[code] || e.message || 'The request failed.', timeMs: Math.round(Date.now() - started), redirects, finalUrl: url.toString() };
  }
}

module.exports = { send, parseUrl, buildHeaders, ApiTesterError, METHODS, MAX_RESPONSE_BYTES };
