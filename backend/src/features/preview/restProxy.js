'use strict';

/**
 * Pure rules for the browser-preview REST proxy (FR-PRV-001/002). No network access here; fully unit-tested.
 *
 * The Studio page may only call its own server (Content-Security-Policy), so preview REST calls go through
 * the server to the project's configured API base URL for Development or Testing. To keep the server from
 * becoming a general proxy, the target must be under that base URL AND its host must be on the
 * PREVIEW_ALLOWED_HOSTS list.
 */
const { AppError } = require('../../shared/errors/AppError');

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const isWrite = (method) => method !== 'GET';

/** "localhost", "localhost:4100", "192.168.1.10:4100" entries; an entry without a port allows any port. */
function hostAllowed(url, allowedHosts) {
  const host = url.hostname.toLowerCase();
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  return (allowedHosts || []).some((entry) => {
    const [h, p] = String(entry).toLowerCase().trim().split(':');
    return h === host && (!p || p === port);
  });
}

/**
 * Resolves `path` (and query) against the base URL. The result must stay under the base URL:
 * same origin, below the base path, no "..", no scheme or host in the path.
 */
function buildTargetUrl(baseUrl, path, query) {
  if (typeof baseUrl !== 'string' || !/^https?:\/\//.test(baseUrl)) throw AppError.badRequest('This environment has no API base URL in the project settings.');
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || /:\/\/|\\/.test(path) || /(^|\/)\.\.?(\/|$)/.test(path))
    throw AppError.badRequest('The path must be relative to the project API base URL, e.g. "/work-orders".');
  const base = new URL(baseUrl);
  const basePath = base.pathname.replace(/\/+$/, '');
  const target = new URL(`${basePath}${path}`, base.origin);
  Object.entries(query || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') target.searchParams.append(k, String(v));
  });
  if (target.origin !== base.origin || !(target.pathname === basePath || target.pathname.startsWith(`${basePath}/`) || basePath === ''))
    throw AppError.badRequest('The path must stay under the project API base URL.');
  return target;
}

/** Checks a preview REST call before it is sent. Returns { url, write }. */
function checkRestCall({ baseUrl, method, path, query, confirmWrite }, allowedHosts) {
  if (!METHODS.includes(method)) throw AppError.badRequest(`Method must be one of ${METHODS.join(', ')}.`);
  const url = buildTargetUrl(baseUrl, path, query);
  if (!hostAllowed(url, allowedHosts)) {
    throw new AppError(403, 'FORBIDDEN', `Preview may not call ${url.host}. An administrator can allow it with PREVIEW_ALLOWED_HOSTS on the Studio server.`);
  }
  const write = isWrite(method);
  // FR-PRV-002 / CLR-003: every preview call that can change data is confirmed by the developer, every time.
  if (write && confirmWrite !== true) throw new AppError(409, 'CONFIRMATION_REQUIRED', 'This call can change data. Confirm it to run it in preview.');
  return { url, write };
}

/** Audit-safe description of a call: method and path only (never query values or bodies). */
const describeCall = (method, url) => `${method} ${url.pathname}`;

module.exports = { hostAllowed, buildTargetUrl, checkRestCall, describeCall, METHODS };
