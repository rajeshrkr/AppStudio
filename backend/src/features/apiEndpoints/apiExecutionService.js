'use strict';
const { pinnedLookup } = require('../../shared/utils/pinnedLookup');
const { networkFailure } = require('../../shared/errors/networkErrors');
/** Project-approved, JSON-only outbound REST calls. Never accepts caller-supplied URLs. */
const https = require('node:https');
const dns = require('node:dns').promises;
const net = require('node:net');
const { AppError } = require('../../shared/errors/AppError');
const { executeProcedure, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');

function publicIp(ip) {
  const family = net.isIP(ip);
  if (family === 4) {
    const a = ip.split('.').map(Number);
    return !(a[0] === 0 || a[0] === 10 || a[0] === 127 || a[0] >= 224 ||
      (a[0] === 169 && a[1] === 254) || (a[0] === 172 && a[1] >= 16 && a[1] <= 31) ||
      (a[0] === 192 && a[1] === 168) || (a[0] === 100 && a[1] >= 64 && a[1] <= 127) ||
      (a[0] === 192 && a[1] === 0) || (a[0] === 198 && (a[1] === 18 || a[1] === 19)) ||
      (a[0] === 192 && a[1] === 0 && a[2] === 2) ||
      (a[0] === 198 && a[1] === 51 && a[2] === 100) ||
      (a[0] === 203 && a[1] === 0 && a[2] === 113));
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower.startsWith('::ffff:')) return publicIp(lower.slice(7));
    return !(lower === '::' || lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') ||
      /^fe[89ab]/.test(lower) || lower.startsWith('2001:db8:'));
  }
  return false;
}
function validateTarget(base, path) {
  let url;
  try { url = new URL(base); } catch { throw AppError.badRequest('Invalid registered API URL.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443' ||
    url.search || url.hash || net.isIP(url.hostname) || !url.hostname.includes('.') ||
    !/^\/[a-zA-Z0-9_./~%-]*$/.test(path) || path.startsWith('//') || path.includes('..') ||
    /(?:^|\.)localhost$|(?:^|\.)local$|(?:^|\.)internal$|(?:^|\.)test$|(?:^|\.)invalid$|(?:^|\.)example$/.test(url.hostname)) {
    throw AppError.forbidden('Registered API destination is not permitted.');
  }
  return new URL(url.pathname.replace(/\/$/, '') + path, url.origin);
}
function performRequest(url, method, body, timeout, address, family, authHeaders = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const request = https.request(url, {
      method, timeout: timeout * 1000, agent: false,
      lookup: pinnedLookup(address, family),
      headers: { Accept: 'application/json', ...authHeaders, ...(payload === null ? {} : {
        'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload),
      }) },
    }, (response) => {
      let data = ''; let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > 1024 * 1024) { response.destroy(new Error('API response exceeds 1 MB.')); return; }
        data += chunk;
      });
      response.on('end', () => {
        if (response.statusCode >= 300 && response.statusCode < 400) return reject(AppError.forbidden('API redirects are not allowed.'));
        let json;
        try { json = data ? JSON.parse(data) : null; } catch { return reject(AppError.badRequest('API returned non-JSON data.')); }
        resolve({ statusCode: response.statusCode, data: json });
      });
      response.on('error', reject);
    });
    request.on('timeout', () => request.destroy(new Error('API request timed out.')));
    request.on('error', reject);
    if (payload !== null) request.write(payload);
    request.end();
  });
}
async function executeApprovedEndpoint(req, projectId, endpointId, inputs) {
  const result = await executeProcedure('MobileCode_ProjectApiEndpoint_List_sp', [
    param.int('ProjectID', projectId),
  ], dbContext(req));
  const endpoint = (result.recordsets[0] || []).find(row => Number(row.EndpointID) === endpointId && Boolean(row.IsActive));
  if (!endpoint) throw AppError.forbidden('Endpoint is not approved for this project.');
  const method = String(endpoint.HttpMethod).toUpperCase();
  if (!['GET','POST','PUT','PATCH','DELETE'].includes(method)) throw AppError.forbidden('Unsupported API method.');
  const url = validateTarget(endpoint.BaseUrl, endpoint.RelativePath);
  if (inputs.query) {
    for (const [key, value] of Object.entries(inputs.query)) {
      if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key) || !['string','number','boolean'].includes(typeof value))
        throw AppError.badRequest('Invalid API query parameters.');
      url.searchParams.set(key, String(value));
    }
  }
  if (['GET','DELETE'].includes(method) && inputs.body !== undefined) throw AppError.badRequest('Request body is not supported for this method.');
  const resolved = await dns.lookup(url.hostname, { all: true, verbatim: true });
  if (!resolved.length || resolved.some(item => !publicIp(item.address))) throw AppError.forbidden('API hostname resolves to a restricted address.');
  const timeout = Math.min(30, Math.max(1, Number(endpoint.TimeoutSeconds) || 30));
  const {getHeaders}=require('./apiCredentialService');
  const authHeaders=await getHeaders(req,projectId,endpointId);
  let response;
  try { response = await performRequest(url, method, inputs.body, timeout, resolved[0].address, resolved[0].family, authHeaders); }
  catch (error) {
    if (error instanceof AppError) throw error;
    throw networkFailure(error, url, { what: `API ${url.hostname}`, address: resolved[0].address });
  }
  const success = response.statusCode >= 200 && response.statusCode < 300;
  return {
    MsgCode: success ? 0 : 1,
    Message: success ? 'Success' : 'API returned an unsuccessful HTTP status.',
    StatusCode: response.statusCode,
    Data: response.data,
    CorrelationId: req.correlationId || req.id || null,
  };
}
module.exports = { executeApprovedEndpoint, publicIp, validateTarget };
