/**
 * Central HTTP client for the Studio REST API.
 * - Adds the bearer token and a correlation ID to each request.
 * - Normalizes failures into ApiError (code, message, correlationId, field details).
 * - Broadcasts session expiry so the app can return to the sign-in screen.
 */
const API_BASE = '/api';
const SESSION_KEY = 'rnlcs.session';
export const UNAUTHORIZED_EVENT = 'rnlcs:unauthorized';
/** Fired for every failed call that carries technical details (sent by the server to Admin only). */
export const API_ERROR_EVENT = 'rnlcs:api-error';

export class ApiError extends Error {
  constructor({ status, code, message, correlationId, details, technical, method, path }) {
    super(message);
    this.technical = technical && typeof technical === 'object' ? technical : null;
    this.method = method;
    this.path = path;
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.correlationId = correlationId;
    this.details = details || [];
  }

  /** Map of field -> message from server validation details. */
  get fieldErrors() {
    return Object.fromEntries(this.details.map((d) => [d.field, d.message]));
  }
}

/** Message when the server sent none (e.g. a proxy error page). */
export function statusMessage(status) {
  if (status === 400) return 'The request was not accepted. Check the entered values.';
  if (status === 401) return 'Your session has ended. Sign in again.';
  if (status === 403) return 'You do not have permission to do this.';
  if (status === 404) return 'The item was not found. It may have been deleted; reload the page.';
  if (status === 409) return 'The item was changed by someone else. Reload the page and try again.';
  if (status === 413) return 'The data sent is too large.';
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status === 502 || status === 503) return 'The Studio server is not reachable or is restarting. Try again in a moment.';
  if (status === 504) return 'The server did not respond in time. Try again in a moment.';
  if (status >= 500) return 'The server could not complete this request. Give the reference to the administrator.';
  return 'The request failed. Please try again.';
}

function raise(fields) {
  const error = new ApiError(fields);
  if (error.technical && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(API_ERROR_EVENT, { detail: error }));
  return error;
}

export function readSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeSession(session) {
  try {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Storage may be unavailable (private mode); session then lasts for this page only.
  }
}

function newCorrelationId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `c-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function buildQuery(params) {
  if (!params) return '';
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') qs.append(key, value);
  });
  const text = qs.toString();
  return text ? `?${text}` : '';
}

async function request(method, path, { body, params, signal, raw, contentType } = {}) {
  const session = readSession();
  const headers = { Accept: 'application/json', 'X-Correlation-ID': newCorrelationId() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (raw !== undefined) headers['Content-Type'] = contentType || 'application/octet-stream';
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}${buildQuery(params)}`, {
      method,
      headers,
      body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the Studio server. Check your connection and try again.',
      correlationId: headers['X-Correlation-ID'],
    });
  }

  if (response.status === 204) return null;

  let payload = null;
  const responseType = response.headers.get('content-type') || '';
  if (responseType.includes('application/json')) payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = payload?.error || payload || {};
    if (response.status === 401 && path !== '/auth/login') {
      writeSession(null);
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: error.message }));
    }
    throw raise({
      status: response.status,
      code: error.code || `HTTP_${response.status}`,
      message: error.message || statusMessage(response.status),
      correlationId: error.correlationId || response.headers.get('X-Correlation-ID'),
      details: error.details,
      technical: error.technical,
      method,
      path,
    });
  }
  return payload;
}

/**
 * POST that returns a file. Resolves { blob, fileName, headers }; failures are normalized like JSON calls.
 */
async function download(path) {
  const session = readSession();
  const headers = { 'X-Correlation-ID': newCorrelationId() };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { method: 'POST', headers });
  } catch {
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the Studio server. Check your connection and try again.',
      correlationId: headers['X-Correlation-ID'],
    });
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const error = payload?.error || payload || {};
    if (response.status === 401) {
      writeSession(null);
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: error.message }));
    }
    throw raise({
      status: response.status,
      code: error.code || `HTTP_${response.status}`,
      message: error.message || statusMessage(response.status),
      correlationId: error.correlationId,
      details: error.details,
      technical: error.technical,
      method: 'POST',
      path,
    });
  }
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  return { blob: await response.blob(), fileName: match ? match[1] : 'download.zip', headers: response.headers };
}

/** Saves a Blob to the user's device. */
export function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const http = {
  get: (path, options) => request('GET', path, options),
  post: (path, body, options) => request('POST', path, { ...options, body }),
  put: (path, body, options) => request('PUT', path, { ...options, body }),
  delete: (path, options) => request('DELETE', path, options),
  download,
  /** Sends a file as the request body (e.g. a ZIP), with query parameters. Errors like any other call. */
  upload: (path, file, params, options) => request('POST', path, { ...options, params, raw: file, contentType: file.type || 'application/zip' }),
};
