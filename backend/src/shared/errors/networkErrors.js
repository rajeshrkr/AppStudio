'use strict';

/**
 * Why an outgoing HTTP call (Generic API, REST API endpoints) failed, in words the person configuring it can act on.
 * The reason comes from the Node.js network / TLS error code; host and port are shown (they are part of the saved
 * settings), never the path, query, body or credentials. Admin also gets `technical` (code, address, message).
 */
const { AppError } = require('./AppError');

const CERT_CODES = new Set([
  'SELF_SIGNED_CERT_IN_CHAIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_GET_ISSUER_CERT',
  'CERT_UNTRUSTED',
]);

function reasonFor(e, url) {
  const code = (e && e.code) || '';
  const host = url.hostname;
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  const where = `${host}:${port}`;
  if (CERT_CODES.has(code)) {
    return `The certificate of ${host} is not trusted by the Studio server (usually a company / internal certificate that the browser trusts but Node.js does not). Ask the administrator to set NODE_EXTRA_CA_CERTS to the company root certificate file (.pem) on the Studio server and restart the backend.`;
  }
  if (code === 'CERT_HAS_EXPIRED') return `The certificate of ${host} has expired. Ask the API team to renew it.`;
  if (code === 'CERT_NOT_YET_VALID') return `The certificate of ${host} is not valid yet. Check the date and time on the Studio server.`;
  if (code === 'ERR_TLS_CERT_ALTNAME_INVALID' || code === 'ERR_TLS_CERT_ALTNAME_FORMAT') return `The certificate of ${host} is issued for a different host name. Use the host name the certificate was issued for in the URL.`;
  if (code === 'EPROTO' || code === 'ERR_SSL_WRONG_VERSION_NUMBER' || /wrong version number|packet length too long/i.test((e && e.message) || '')) {
    return `${where} did not answer with HTTPS. Check http:// or https:// and the port in the Generic API URL.`;
  }
  if (code === 'ECONNREFUSED') return `${where} refused the connection: no service is listening on that port. Check the port in the URL and that the API service is running.`;
  if (code === 'ECONNRESET' || code === 'EPIPE') return `${where} closed the connection. A firewall or proxy may be blocking the Studio server, or the API expects a different protocol (http / https).`;
  if (code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT') return `No answer from ${where}: a firewall may be blocking the Studio server, or the server needs a proxy to reach this host. Ask the network team to allow the Studio server to reach ${where}.`;
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return `The Studio server has no network route to ${where}. Ask the network team to allow it (or a proxy may be required).`;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `The host ${host} could not be found from the Studio server (DNS). Check the host name, or the server's DNS settings.`;
  return `The Studio server could not connect to ${where}${code ? ` (${code})` : ''}.`;
}

/** e: the error from http(s).request; url: URL object; what: e.g. 'Generic API'. */
function networkFailure(e, url, { what = 'API', address } = {}) {
  const err = new AppError(502, 'API_UNREACHABLE', `${what}: ${reasonFor(e, url)}`);
  err.technical = {
    source: what,
    host: url.host,
    driverCode: e && e.code,
    exceptionType: e && e.name,
    operation: address ? `connect ${address}:${url.port || (url.protocol === 'https:' ? 443 : 80)}` : undefined,
    originalMessage: e && e.message,
  };
  return err;
}

module.exports = { networkFailure, reasonFor };
