'use strict';
/**
 * App sign-in for installed apps (Increment 90).
 *
 * Real app users live on the company server (HRMS / ERP). The app's login procedure (or the Generic API) checks the
 * user; when it answers OK (MsgCode 0, or no MsgCode) the Studio server opens a session for the user ID it returned
 * and the device that asked. Every later call carries the session token; the server fills @UserID and @DeviceID
 * from the session. Values the app sends for UserID / DeviceID are ignored.
 *
 * The token is 32 random bytes; only its SHA-256 hash is stored (MobileCode_AppSession). All database access is
 * through MobileCode_ stored procedures.
 *
 * Per-user API token (Increment 96): when the company API needs each user's own token (e.g. header Authtoken), the
 * login procedure returns it in a column (from the company's user table); when it has none, a second "token procedure"
 * gets it. The Studio server keeps it encrypted with the session and adds it to every Generic API call of that user.
 * It is removed from the login reply: the app never receives it.
 */
const crypto = require('node:crypto');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { AppError } = require('../../shared/errors/AppError');
const { encrypt, decrypt } = require('../apiEndpoints/apiCredentialService');

const TOKEN_PREFIX = 'rnas_';
const DEVICE_ID = /^[A-Za-z0-9._:-]{8,128}$/;
const IDENTITY_NAMES = ['userid', 'deviceid'];
const ENVIRONMENT_NAME = { development: 'Development', testing: 'Testing' };

const hashToken = (token) => crypto.createHash('sha256').update(String(token), 'utf8').digest();
const newToken = () => TOKEN_PREFIX + crypto.randomBytes(32).toString('base64url');
const ctx = (req) => ({ correlationId: req && req.correlationId });

/** Inputs without UserID / DeviceID (any case, with or without @): those come from the session only. */
function withoutIdentity(inputs) {
  return Object.fromEntries(Object.entries(inputs || {}).filter(([k]) => !IDENTITY_NAMES.includes(String(k).replace(/^@/, '').toLowerCase())));
}

/** Project's app sign-in settings or null. */
async function loginSettings(req, projectId) {
  const row = await executeProcedureSingle('MobileCode_ProjectAppLogin_Get_sp', [param.int('ProjectID', Number(projectId))], ctx(req));
  if (!row) return null;
  return {
    enabled: Boolean(row.IsEnabled),
    operationKey: row.LoginOperationKey,
    userIdColumn: row.UserIdColumn,
    sessionHours: Number(row.SessionHours) || 8,
    tokenColumn: row.TokenColumn || '',
    tokenOperationKey: row.TokenOperationKey || '',
    userIdParameter: row.UserIdParameter || 'UserID',
    deviceIdParameter: typeof row.DeviceIdParameter === 'string' ? row.DeviceIdParameter : 'DeviceID',
  };
}

function checkDevice({ deviceId, platform, deviceName, appVersion }) {
  if (typeof deviceId !== 'string' || !DEVICE_ID.test(deviceId)) throw AppError.badRequest('The app did not send a valid device ID. Update the app and try again.');
  const short = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
  return { deviceId, platform: short(platform, 20), deviceName: short(deviceName, 100), appVersion: short(appVersion, 30) };
}

/**
 * Runs an allowed project procedure for an app call in the project's execution mode, with the session identity.
 * identity: { userId?, deviceId }. Generic API: always sent. Direct SP: sent when the procedure declares the parameter.
 */
async function runForApp(req, projectId, row, inputs, environmentKey, identity, { tokenUse = 'session' } = {}) {
  const genericApi = require('../genericApi/genericApiService');
  const mode = await genericApi.executionMode(req, projectId);
  const clean = withoutIdentity(inputs);
  if (mode === 'GENERIC_API') {
    return genericApi.executeAllowed(req, projectId, row, clean, ENVIRONMENT_NAME[environmentKey], { identity, tokenUse });
  }
  if (mode === 'DIRECT_SP') {
    // Direct SP from an app uses the project's SQL connection (databases enabled for testing, as Preview).
    return require('../projects/projectSqlTestService').run(req, projectId, row, clean, { persist: true, identity });
  }
  throw new AppError(409, 'EXECUTION_MODE_NOT_SUPPORTED', 'This project calls REST endpoints; stored procedures are not available to the app.');
}

const columnOf = (row, name) => (row ? Object.keys(row).find((k) => k.toLowerCase() === String(name).toLowerCase()) : undefined);
const firstRow = (result) => (result && result.resultSets && result.resultSets[0] && result.resultSets[0].rows ? result.resultSets[0].rows[0] : null);
const tokenText = (v) => (v === null || v === undefined ? '' : String(v).trim());

/** The login reply without the token column, in every result set: the app never receives the user's API token. */
function withoutColumn(result, column) {
  if (!column || !result || !Array.isArray(result.resultSets)) return result;
  const drop = (k) => k.toLowerCase() === column.toLowerCase();
  return {
    ...result,
    resultSets: result.resultSets.map((set) => ({
      ...set,
      columns: (set.columns || []).filter((c) => !drop(String(c))),
      rows: (set.rows || []).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop(k)))),
    })),
  };
}

/**
 * The user's API token: the login's token column, or (when empty) the token procedure's. Null when the project does
 * not use a per-user token. Throws when a token is needed and none comes back.
 */
async function userApiToken(req, projectId, settings, loginRow, environmentKey, identity) {
  if (!settings.tokenColumn) {
    // A user token header with no token column would sign the user in and then refuse every call: say it now.
    const genericApi = require('../genericApi/genericApiService');
    const exec = await genericApi.loadSettings(req, projectId);
    let header = '';
    try {
      header = exec && exec.ContractJson ? JSON.parse(exec.ContractJson).userTokenHeader : '';
    } catch {
      header = '';
    }
    if (exec && exec.ExecutionMode === 'GENERIC_API' && header) {
      throw new AppError(409, 'APP_LOGIN_NO_TOKEN_COLUMN', `The Generic API sends each user's token in "${header}", but App sign-in has no token column. Set it in Project > Execution Mode > App sign-in.`);
    }
    return null;
  }
  const fromLogin = tokenText(loginRow[columnOf(loginRow, settings.tokenColumn)]);
  if (fromLogin) return fromLogin;
  if (!settings.tokenOperationKey) {
    throw new AppError(502, 'APP_LOGIN_NO_TOKEN', `The login did not return the user's API token (column "${settings.tokenColumn}"), and no token procedure is set. Check Project > Execution Mode > App sign-in.`);
  }
  // No token in the company table yet: the token procedure gets (or creates) one for this user.
  const genericApi = require('../genericApi/genericApiService');
  const tokenRow = await genericApi.findAllowedProcedure(req, projectId, { key: settings.tokenOperationKey });
  if (!tokenRow) throw AppError.forbidden('The token procedure is no longer on the project\'s allowed list.');
  const result = await runForApp(req, projectId, tokenRow, {}, environmentKey, identity, { tokenUse: 'signIn' });
  const row = firstRow(result);
  if (row && columnOf(row, 'MsgCode') && Number(row[columnOf(row, 'MsgCode')]) !== 0) {
    const desc = columnOf(row, 'MsgDesc') ? tokenText(row[columnOf(row, 'MsgDesc')]) : '';
    throw new AppError(502, 'APP_LOGIN_NO_TOKEN', `Your API token could not be issued${desc ? `: ${desc}` : '.'} Contact the administrator.`);
  }
  const issued = row ? tokenText(row[columnOf(row, settings.tokenColumn)]) : '';
  if (!issued) {
    throw new AppError(502, 'APP_LOGIN_NO_TOKEN', `The token procedure did not return the column "${settings.tokenColumn}". Check Project > Execution Mode > App sign-in.`);
  }
  return issued;
}

/**
 * POST /api/app/:projectId/:environment/login
 * body: { deviceId, platform, deviceName, appVersion, parameters } -> the login procedure's reply, plus
 * session: { token, expiresAtUtc, userId } when the login succeeded.
 */
async function login(req, projectId, environmentKey, body) {
  const settings = await loginSettings(req, projectId);
  if (!settings || !settings.enabled) throw new AppError(409, 'APP_LOGIN_NOT_SET', 'App sign-in is not set up for this project (Project > Execution Mode > App sign-in).');
  const device = checkDevice(body || {});
  const genericApi = require('../genericApi/genericApiService');
  const row = await genericApi.findAllowedProcedure(req, projectId, { key: settings.operationKey });
  if (!row) throw AppError.forbidden('The login procedure is no longer on the project\'s allowed list.');
  const parameters = body && typeof body.parameters === 'object' && !Array.isArray(body.parameters) ? body.parameters : {};
  req.monitorProjectId = Number(projectId);
  // The login itself is signed with the project sign-in only (the user has no token yet).
  const raw = await runForApp(req, projectId, row, parameters, environmentKey, { deviceId: device.deviceId }, { tokenUse: 'signIn' });
  const result = withoutColumn(raw, settings.tokenColumn);
  const first = firstRow(raw);
  // MsgCode other than 0: the company login refused (wrong password ...). The app shows MsgDesc; no session.
  if (!first || (Object.prototype.hasOwnProperty.call(first, 'MsgCode') && Number(first.MsgCode) !== 0)) return { ...result, session: null };
  const key = Object.keys(first).find((k) => k.toLowerCase() === String(settings.userIdColumn).toLowerCase());
  const userId = key ? first[key] : null;
  if (userId === null || userId === undefined || String(userId).trim() === '') {
    throw new AppError(502, 'APP_LOGIN_NO_USER', `The login procedure did not return the user ID column "${settings.userIdColumn}". Check Project > Execution Mode > App sign-in.`);
  }
  const apiToken = await userApiToken(req, projectId, settings, first, environmentKey, { userId: String(userId).trim(), deviceId: device.deviceId });
  const token = newToken();
  const created = await executeProcedureSingle(
    'MobileCode_AppSession_Create_sp',
    [
      param.int('ProjectID', Number(projectId)),
      param.binary('TokenHash', hashToken(token), 32),
      param.nvarchar('UserID', String(userId).trim().slice(0, 128), 128),
      param.nvarchar('DeviceID', device.deviceId, 128),
      param.nvarchar('Platform', device.platform, 20),
      param.nvarchar('DeviceName', device.deviceName, 100),
      param.nvarchar('AppVersion', device.appVersion, 30),
      param.nvarchar('Environment', environmentKey, 20),
      param.int('SessionHours', settings.sessionHours),
      param.nvarchar('ApiTokenEncrypted', apiToken ? encrypt(apiToken) : null),
    ],
    ctx(req),
  );
  return { ...result, session: { token, userId: String(userId).trim(), expiresAtUtc: created && created.ExpiresAtUtc } };
}

const STATE_ERRORS = {
  EXPIRED: [401, 'APP_SESSION_EXPIRED', 'Your session has expired. Sign in again.'],
  SIGNED_OUT: [401, 'APP_SESSION_SIGNED_OUT', 'You were signed out. Sign in again.'],
  DEVICE_BLOCKED: [403, 'APP_DEVICE_BLOCKED', 'This device is blocked for the app. Contact the administrator.'],
};

/** Session of the X-App-Session header ({ sessionId, projectId, userId, deviceId, environment }) or null without header. */
async function sessionFromRequest(req) {
  const token = req.get('X-App-Session');
  if (!token) return null;
  if (!token.startsWith(TOKEN_PREFIX) || token.length > 120) throw new AppError(401, 'APP_SESSION_INVALID', 'Your session is not valid. Sign in again.');
  const row = await executeProcedureSingle('MobileCode_AppSession_Validate_sp', [param.binary('TokenHash', hashToken(token), 32)], ctx(req));
  if (!row) throw new AppError(401, 'APP_SESSION_INVALID', 'Your session is not valid. Sign in again.');
  if (row.SessionState !== 'ACTIVE') throw new AppError(...(STATE_ERRORS[row.SessionState] || STATE_ERRORS.EXPIRED));
  let apiToken = null;
  if (row.ApiTokenEncrypted) {
    try {
      apiToken = decrypt(row.ApiTokenEncrypted);
    } catch {
      // Encryption key changed on the server: the stored token cannot be read.
      throw new AppError(401, 'APP_SESSION_INVALID', 'Your session is not valid. Sign in again.');
    }
  }
  return { sessionId: Number(row.SessionID), projectId: Number(row.ProjectID), userId: row.UserID, deviceId: row.DeviceID, environment: row.Environment, apiToken };
}

/** Express middleware: req.appSession from the X-App-Session header (no header: null). */
async function optionalAppSession(req, res, next) {
  try {
    req.appSession = await sessionFromRequest(req);
    next();
  } catch (e) {
    next(e);
  }
}

/** POST /api/app/logout: ends the session of the X-App-Session header. */
async function logout(req) {
  const token = req.get('X-App-Session');
  if (!token || !token.startsWith(TOKEN_PREFIX)) return { signedOut: 0 };
  const r = await executeProcedureSingle(
    'MobileCode_AppSession_Revoke_sp',
    [param.binary('TokenHash', hashToken(token), 32), param.nvarchar('Reason', 'Signed out in the app', 200)],
    ctx(req),
  );
  return { signedOut: (r && r.SignedOut) || 0 };
}

/** Studio: sessions and blocked devices of a project. */
async function listSessions(req, projectId, { activeOnly = true, search = '' } = {}) {
  const { recordsets } = await executeProcedure(
    'MobileCode_AppSession_List_sp',
    [param.int('ProjectID', Number(projectId)), param.bit('ActiveOnly', activeOnly), param.nvarchar('Search', String(search || '').slice(0, 128), 128)],
    ctx(req),
  );
  return { sessions: recordsets[0] || [], blockedDevices: recordsets[1] || [] };
}

module.exports = {
  login,
  logout,
  loginSettings,
  sessionFromRequest,
  optionalAppSession,
  runForApp,
  withoutIdentity,
  listSessions,
  hashToken,
  TOKEN_PREFIX,
};
