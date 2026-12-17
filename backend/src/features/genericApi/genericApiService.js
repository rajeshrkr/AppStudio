'use strict';
const { pinnedLookup } = require('../../shared/utils/pinnedLookup');
/**
 * Generic API execution (Project > Execution Mode = Generic API): an allowed project stored procedure is sent to the
 * company's single generic API instead of SQL Server. Used by Studio Preview (allowed-procedure execute route), the
 * Execution Mode "Test call" and the gateway (generated apps). Callers have already checked the user's project access.
 *
 * Safety: the URL comes only from the saved project settings; the procedure must be on the project's allowed list;
 * credentials are added here on the server (never sent to the browser or the app); no redirects; time and size limits.
 * Internal hosts (private network, http) are allowed only when listed in RNLCS_GENERIC_API_ALLOWED_HOSTS.
 */
const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns').promises;
const net = require('node:net');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { AppError } = require('../../shared/errors/AppError');
const { publicIp } = require('../apiEndpoints/apiExecutionService');
const { decrypt } = require('../apiEndpoints/apiCredentialService');
const { normalizeContract, buildRequest, normalizeResponse } = require('./genericApiContract');
const { networkFailure } = require('../../shared/errors/networkErrors');

const IDENT = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;
const BLOCKED_HEADERS = ['host', 'content-length', 'connection', 'transfer-encoding', 'authorization', 'cookie', 'accept', 'content-type'];

/** Environment of a call -> saved URL column. */
function urlForEnvironment(settings, environment) {
  const e = String(environment || '').toLowerCase();
  if (e === 'development') return settings.GenericApiUrlDev;
  if (e === 'testing' || e === 'simulation') return settings.GenericApiUrlTest;
  if (e === 'production' || e === 'live') return settings.GenericApiUrlProd;
  return null;
}

const allowedHosts = () =>
  String(process.env.RNLCS_GENERIC_API_ALLOWED_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

/** Resolves and checks the target. Returns { url, address, family }. */
async function checkTarget(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw AppError.badRequest('The Generic API URL for this environment is not valid.');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) {
    throw AppError.forbidden('The Generic API URL is not permitted.');
  }
  const listed = allowedHosts().includes(url.hostname.toLowerCase());
  if (url.protocol === 'http:' && !listed) throw AppError.forbidden('An http:// Generic API URL must be listed in RNLCS_GENERIC_API_ALLOWED_HOSTS on the Studio server.');
  let addresses;
  if (net.isIP(url.hostname)) addresses = [{ address: url.hostname, family: net.isIP(url.hostname) }];
  else {
    try {
      addresses = await dns.lookup(url.hostname, { all: true, verbatim: true });
    } catch {
      throw new AppError(502, 'GENERIC_API_UNREACHABLE', `The Generic API host ${url.hostname} could not be found.`);
    }
  }
  if (!addresses.length) throw new AppError(502, 'GENERIC_API_UNREACHABLE', `The Generic API host ${url.hostname} could not be found.`);
  if (!listed && addresses.some((a) => !publicIp(a.address))) {
    throw AppError.forbidden(`The Generic API host ${url.hostname} is on a private network. List it in RNLCS_GENERIC_API_ALLOWED_HOSTS on the Studio server to allow it.`);
  }
  return { url, address: addresses[0].address, family: addresses[0].family };
}

function authHeaders(settings) {
  const type = settings.AuthType || 'None';
  if (type === 'None') return {};
  if (!settings.SecretEncrypted) throw AppError.badRequest('Enter the Generic API secret in Project > Execution Mode.');
  const secret = decrypt(settings.SecretEncrypted);
  if (type === 'Bearer') return { Authorization: `Bearer ${secret}` };
  if (type === 'Basic') {
    const user = settings.UsernameEncrypted ? decrypt(settings.UsernameEncrypted) : '';
    return { Authorization: `Basic ${Buffer.from(`${user}:${secret}`).toString('base64')}` };
  }
  const header = String(settings.AuthHeaderName || '');
  if (type === 'ApiKey' && /^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(header) && !BLOCKED_HEADERS.includes(header.toLowerCase())) return { [header]: secret };
  throw AppError.forbidden('The saved Generic API credential is not valid.');
}

function send({ url, address, family }, method, body, timeoutMs, headers) {
  const payload = JSON.stringify(body);
  if (Buffer.byteLength(payload) > MAX_REQUEST_BYTES) return Promise.reject(AppError.badRequest('The request to the Generic API is too large.'));
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const request = client.request(
      url,
      {
        method,
        timeout: timeoutMs,
        agent: false,
        lookup: pinnedLookup(address, family),
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), ...headers },
      },
      (response) => {
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_RESPONSE_BYTES) {
            response.destroy(new AppError(502, 'GENERIC_API_TOO_LARGE', 'The Generic API reply is larger than 4 MB.'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => {
          if (response.statusCode >= 300 && response.statusCode < 400) return reject(AppError.forbidden('Generic API redirects are not allowed.'));
          const textBody = Buffer.concat(chunks).toString('utf8');
          let data = null;
          try {
            data = textBody ? JSON.parse(textBody) : null;
          } catch {
            return reject(new AppError(502, 'GENERIC_API_NOT_JSON', `The Generic API did not return JSON (HTTP ${response.statusCode}).`));
          }
          resolve({ statusCode: response.statusCode, data });
        });
        response.on('error', reject);
      },
    );
    request.on('timeout', () => request.destroy(new AppError(504, 'GENERIC_API_TIMEOUT', `The Generic API ${url.host} did not answer within ${Math.round(timeoutMs / 1000)} seconds. Check that the API is running, or raise RNLCS_GENERIC_API_TIMEOUT_SECONDS (up to 60).`)));
    request.on('error', (e) => reject(e instanceof AppError ? e : networkFailure(e, url, { what: 'Generic API', address })));
    request.write(payload);
    request.end();
  });
}

/**
 * "Sent: A. Not sent: B" when the call did not send every input parameter of the procedure (read from the project's
 * SQL connection; skipped quietly when that is not reachable). Parameter names only, never values.
 */
async function missingParameterHint(req, projectId, row, parameters) {
  const sent = Object.keys(parameters || {});
  const sentText = sent.length ? `Sent: ${sent.join(', ')}.` : 'No parameters were sent.';
  if (!row.ConnectionID) return sentText;
  try {
    const { describeProcedure } = require('../projects/projectSqlConnectionService');
    const list = await Promise.race([
      describeProcedure(req, Number(projectId), Number(row.ConnectionID), row.SchemaName, row.ProcedureName),
      new Promise((resolve) => setTimeout(() => resolve(null), 8000).unref()),
    ]);
    if (!Array.isArray(list)) return sentText;
    const lower = new Set(sent.map((n) => n.toLowerCase()));
    const missing = list.filter((p) => !p.isOutput && !lower.has(String(p.name).toLowerCase())).map((p) => p.name);
    if (!missing.length) return sentText;
    return `${sentText} Not sent: ${missing.join(', ')} — the procedure fails without a value unless it has a default. Map ${missing.length > 1 ? 'them' : 'it'} in the screen's data source inputs.`;
  } catch {
    return sentText;
  }
}

/** Copy of a reply for the test call: keys like password / token / secret masked, at most ~4 KB of JSON. */
function maskReply(data) {
  const SECRET_KEY = /pass(word)?|pwd|token|secret|api[-_]?key|authorization/i;
  const walk = (v, depth) => {
    if (depth > 6) return '…';
    if (Array.isArray(v)) return v.slice(0, 20).map((x) => walk(x, depth + 1));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0, 50).map(([k, x]) => [k, SECRET_KEY.test(k) ? '***' : walk(x, depth + 1)]));
    return v;
  };
  const masked = walk(data, 0);
  const text = JSON.stringify(masked);
  return text && text.length > 4000 ? `${text.slice(0, 4000)}… (cut at 4 KB)` : masked;
}

/** Inputs as sent by Preview / the app: { Name: value }; names are checked, values must be plain. */
function checkInputs(inputs) {
  if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) throw AppError.badRequest('Invalid procedure inputs.');
  const names = Object.keys(inputs);
  if (names.length > 50) throw AppError.badRequest('Too many procedure inputs.');
  const out = {};
  for (const name of names) {
    const clean = name.replace(/^@/, '');
    if (!IDENT.test(clean)) throw AppError.badRequest(`Invalid parameter name ${name}.`);
    const v = inputs[name];
    if (!(v === null || ['string', 'number', 'boolean'].includes(typeof v))) throw AppError.badRequest(`Parameter ${clean} must be text, a number, true / false or empty.`);
    out[clean] = v;
  }
  return out;
}

/**
 * Names the session identity is sent as (Project > Execution Mode > App sign-in): { user: 'UserID', device: 'DeviceID' }.
 * device '' = the device ID is not sent (APIs whose procedures have no device parameter).
 */
async function identityNames(req, projectId) {
  const row = await executeProcedureSingle('MobileCode_ProjectAppLogin_Get_sp', [param.int('ProjectID', Number(projectId))], dbContext(req));
  const user = row && typeof row.UserIdParameter === 'string' && row.UserIdParameter.trim() ? row.UserIdParameter.trim() : 'UserID';
  const device = row && typeof row.DeviceIdParameter === 'string' ? row.DeviceIdParameter.trim() : 'DeviceID';
  return { user, device };
}

/**
 * Headers of one call: the project sign-in (Execution Mode > Sign-in), plus the user's own API token when the
 * contract names a user token header (Increment 96). tokenUse:
 *   'session' an app call after login: the session's token is required (sign in again when missing)
 *   'signIn'  the login / token procedure itself: no user token yet
 *   'studio'  Preview / Test call: the saved test token, when there is one
 */
function callHeaders(settings, contract, { tokenUse = 'studio', identity = null } = {}) {
  const headers = authHeaders(settings);
  const name = contract.userTokenHeader;
  if (!name) return headers;
  let token = null;
  if (tokenUse === 'session') {
    token = identity && identity.apiToken;
    if (!token) throw new AppError(401, 'APP_SESSION_NO_TOKEN', 'Your sign-in has no API token. Sign in again.');
  } else if (tokenUse === 'studio' && settings.TestTokenEncrypted) {
    token = decrypt(settings.TestTokenEncrypted);
  }
  if (!token) return headers;
  if (/[\r\n]/.test(token) || token.length > 4000) throw new AppError(502, 'APP_TOKEN_INVALID', 'The saved API token is not valid. Sign in again.');
  // The user's token replaces a project header of the same name.
  for (const k of Object.keys(headers)) if (k.toLowerCase() === name.toLowerCase()) delete headers[k];
  return { ...headers, [name]: token };
}

async function loadSettings(req, projectId) {
  const row = await executeProcedureSingle('MobileCode_ProjectExecutionMode_GetSecret_sp', [param.int('ProjectID', Number(projectId))], dbContext(req));
  return row || null;
}

async function executionMode(req, projectId) {
  const row = await executeProcedureSingle('MobileCode_ProjectExecutionMode_Get_sp', [param.int('ProjectID', Number(projectId))], dbContext(req));
  return (row && row.ExecutionMode) || 'DIRECT_SP';
}

/** Allowed procedure row for "connectionId:schema.procedure" or an AllowedProcedureID. */
async function findAllowedProcedure(req, projectId, { key, allowedProcedureId }) {
  const r = await executeProcedure('MobileCode_ProjectAllowedProcedure_List_sp', [param.int('ProjectID', Number(projectId))], dbContext(req));
  const rows = r.recordsets[0] || [];
  if (allowedProcedureId) return rows.find((x) => Number(x.AllowedProcedureID) === Number(allowedProcedureId)) || null;
  const m = /^(\d+):([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/.exec(String(key || ''));
  if (!m) return null;
  return (
    rows.find(
      (x) => Number(x.ConnectionID) === Number(m[1]) && String(x.SchemaName).toLowerCase() === m[2].toLowerCase() && String(x.ProcedureName).toLowerCase() === m[3].toLowerCase(),
    ) || null
  );
}

/**
 * Runs an allowed procedure through the Generic API. row: allowed-procedure row (SchemaName, ProcedureName).
 * Returns { durationMs, resultSets, outputParameters, returnValue, message, httpStatus }.
 */
/**
 * identity: { userId?, deviceId? } of the app session (or Preview). Sent as UserID / DeviceID parameters with every
 * call; values the app sent under those names are dropped first.
 */
async function executeAllowed(req, projectId, row, inputs, environment, { settings: given, includeReply = false, identity = null, tokenUse = 'studio' } = {}) {
  if (!row || !IDENT.test(row.SchemaName) || !IDENT.test(row.ProcedureName)) throw AppError.forbidden('This stored procedure is not allowed for the project.');
  const settings = given || (await loadSettings(req, projectId));
  if (!settings || settings.ExecutionMode !== 'GENERIC_API') throw AppError.badRequest('The project does not use the Generic API (Project > Execution Mode).');
  const rawUrl = urlForEnvironment(settings, environment);
  if (!rawUrl) throw AppError.badRequest(`Set the Generic API URL for ${environment} in Project > Execution Mode.`);
  let contract;
  try {
    contract = normalizeContract(settings.ContractJson ? JSON.parse(settings.ContractJson) : {});
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw AppError.badRequest('The saved Generic API mapping is not valid JSON.');
  }
  let parameters = checkInputs(inputs);
  if (identity) {
    // The identity comes from the session only: values the app sent under those names are dropped first.
    const names = await identityNames(req, projectId);
    const reserved = ['userid', 'deviceid', names.user.toLowerCase(), names.device.toLowerCase()].filter(Boolean);
    parameters = Object.fromEntries(Object.entries(parameters).filter(([k]) => !reserved.includes(k.toLowerCase())));
    if (identity.userId !== undefined && identity.userId !== null) parameters[names.user] = String(identity.userId);
    if (identity.deviceId && names.device) parameters[names.device] = String(identity.deviceId);
  }
  // Admin error view: which procedure, environment and host failed (never the URL path, query, body or credentials).
  const technical = { source: 'Generic API', procedure: `${row.SchemaName}.${row.ProcedureName}`, environment };
  try {
    technical.host = new URL(rawUrl).host;
  } catch {
    /* reported by checkTarget */
  }
  try {
    const target = await checkTarget(rawUrl);
    const timeoutMs = Math.min(60, Math.max(5, Number(process.env.RNLCS_GENERIC_API_TIMEOUT_SECONDS) || 30)) * 1000;
    const body = buildRequest(contract, { schema: row.SchemaName, procedure: row.ProcedureName, parameters });
    const started = Date.now();
    const headers = callHeaders(settings, contract, { tokenUse, identity });
    technical.headersSent = Object.keys(headers); // names only, never values
    const reply = await send(target, contract.method, body, timeoutMs, headers);
    technical.httpStatus = reply.statusCode;
    const normalized = normalizeResponse(contract, reply);
    const out = { durationMs: Date.now() - started, httpStatus: reply.statusCode, ...normalized };
    if (!out.mappingNote) delete out.mappingNote;
    // Test call only: the API's own reply (first 4 KB, password / token fields masked) to set up the mapping.
    if (includeReply) out.apiReply = maskReply(reply.data);
    return out;
  } catch (e) {
    const err = e instanceof AppError ? e : new AppError(502, 'GENERIC_API_FAILED', 'The company API call failed. Give the reference below to the administrator.');
    err.technical = { ...technical, exceptionType: e && e.name, driverCode: e && typeof e.code === 'string' ? e.code : undefined, originalMessage: e && e.message, ...(err.technical || {}) };
    for (const k of Object.keys(err.technical)) if (err.technical[k] === undefined) delete err.technical[k];
    // Many APIs never answer (or answer with a vague error) when the procedure fails for a missing parameter:
    // compare what was sent with the procedure's parameters and say which ones were not sent.
    if (err.code === 'GENERIC_API_UNAUTHORIZED') {
      // Say what was sent, so the settings to change are clear (header names only).
      const sent = (technical.headersSent || []).filter((h) => !['accept', 'content-type'].includes(h.toLowerCase()));
      const userHeader = contract && contract.userTokenHeader;
      if (!sent.length) {
        err.message = `${err.message} No sign-in header was sent: set "Sign-in to the Generic API" (e.g. API key header Authtoken)${userHeader ? '' : ' or "Per-user token"'} in Project > Execution Mode.`;
      } else if (userHeader && tokenUse === 'studio' && !settings.TestTokenEncrypted) {
        err.message = `${err.message} Sent: ${sent.join(', ')}. Preview / Test call sends no "${userHeader}" without a test user's token (Execution Mode > Per-user token).`;
      } else {
        err.message = `${err.message} Sent: ${sent.join(', ')}. Check that the saved token is valid for this API${userHeader ? ' and belongs to the signed-in user' : ''}.`;
      }
    } else if (err.statusCode === 504 || err.code === 'GENERIC_API_FAILED') {
      const hint = await missingParameterHint(req, projectId, row, parameters);
      if (hint) err.message = `${err.message} ${hint}`;
    }
    throw err;
  }
}

module.exports = { executeAllowed, executionMode, findAllowedProcedure, loadSettings, checkInputs, checkTarget, urlForEnvironment, callHeaders, identityNames };
