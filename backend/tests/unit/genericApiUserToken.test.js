'use strict';

/**
 * Per-user API token on the Generic API (Increment 96), against a stand-in of the office API
 * (POST .../SIM/v1/executesp/, header "Authtoken", body { procedureName, parameters }):
 *   - each user has a token in the company's user table; every call must carry that user's token;
 *   - login checks the user and returns the token; when the user has none, a token procedure issues one;
 *   - the Studio server keeps the token encrypted with the session; the app never receives it.
 */
const http = require('node:http');

jest.mock('../../src/shared/db/procedureClient', () => ({
  executeProcedure: jest.fn(),
  executeProcedureSingle: jest.fn(),
  param: {
    int: (name, value) => ({ name, value }),
    nvarchar: (name, value) => ({ name, value }),
    bit: (name, value) => ({ name, value }),
    binary: (name, value) => ({ name, value }),
    bigInt: (name, value) => ({ name, value }),
  },
}));
jest.mock('../../src/shared/security/projectAccess', () => ({ checkProject: jest.fn().mockResolvedValue(true) }));

process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY = 'k'.repeat(40);
const { executeProcedure, executeProcedureSingle } = require('../../src/shared/db/procedureClient');
const { encrypt } = require('../../src/features/apiEndpoints/apiCredentialService');
const service = require('../../src/features/appSession/appSessionService');
const { executeOperation } = require('../../src/features/gateway/executionService');
const genericApi = require('../../src/features/genericApi/genericApiService');
const { normalizeContract } = require('../../src/features/genericApi/genericApiContract');

// ---- stand-in office API -----------------------------------------------------------------------------------------
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.M03188.sig'; // user M03188's token in the company table
let userTokens; // company "token table": userid -> token
let calls; // what the API received: { path, headers, body }
let issueFails;
const PERMIT = 'mobileapp_workpermit_maintain_approval_Sp';

function officeApi(path, headers, body) {
  const { procedureName: proc, parameters: p = {} } = body;
  if (proc === 'mobileapp_login_Sp') {
    // Login: checks the user; returns the token from the user table ('' when the user has none yet).
    if (p.password !== 'secret') return [200, { Table: [{ MsgCode: 1, MsgDesc: 'Invalid user or password' }] }];
    return [200, { Table: [{ MsgCode: 0, MsgDesc: 'Welcome', EmpCode: p.loginid, EmpName: 'Test User', AuthToken: userTokens[p.loginid] || '' }] }];
  }
  if (proc === 'mobileapp_gettoken_Sp') {
    if (issueFails) return [200, { Table: [{ MsgCode: 1, MsgDesc: 'User is inactive' }] }];
    userTokens[p.userid] = `eyJnew.${p.userid}.sig`;
    return [200, { Table: [{ MsgCode: 0, AuthToken: userTokens[p.userid] }] }];
  }
  // Every other procedure: the Authtoken header must be the token of the user in "userid".
  if (!headers.authtoken || headers.authtoken !== userTokens[p.userid]) return [401, { Message: 'Invalid Authtoken' }];
  if (proc === PERMIT) return [200, { Table: [{ MsgCode: 0, MsgDesc: `Violation saved for ${p.permit_No}` }] }];
  return [200, { Table: [{ ok: 1 }] }];
}

let server;
let port;
beforeAll(async () => {
  server = http.createServer((r, res) => {
    let raw = '';
    r.on('data', (c) => (raw += c));
    r.on('end', () => {
      const body = JSON.parse(raw || '{}');
      calls.push({ path: r.url, headers: r.headers, body });
      const [status, reply] = officeApi(r.url, r.headers, body);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

// ---- Studio database stand-in --------------------------------------------------------------------------------------
const ALLOWED = [
  { AllowedProcedureID: 1, ConnectionID: 2, SchemaName: 'dbo', ProcedureName: 'mobileapp_login_Sp' },
  { AllowedProcedureID: 2, ConnectionID: 2, SchemaName: 'dbo', ProcedureName: 'mobileapp_gettoken_Sp' },
  { AllowedProcedureID: 3, ConnectionID: 2, SchemaName: 'dbo', ProcedureName: PERMIT },
];
let sessions;
let created;
let appLogin;
let execMode;
const req = (headers = {}) => ({ correlationId: 't', user: null, get: (h) => headers[h] || headers[h.toLowerCase()] || undefined });

beforeEach(() => {
  jest.clearAllMocks();
  calls = [];
  created = [];
  sessions = new Map();
  issueFails = false;
  userTokens = { M03188: TOKEN };
  process.env.RNLCS_GENERIC_API_ALLOWED_HOSTS = '127.0.0.1';
  appLogin = {
    IsEnabled: true,
    LoginOperationKey: '2:dbo.mobileapp_login_Sp',
    UserIdColumn: 'EmpCode',
    SessionHours: 8,
    TokenColumn: 'AuthToken',
    TokenOperationKey: '2:dbo.mobileapp_gettoken_Sp',
    UserIdParameter: 'userid',
    DeviceIdParameter: '',
  };
  execMode = {
    ExecutionMode: 'GENERIC_API',
    GenericApiUrlDev: `http://127.0.0.1:${port}/SIM/v1/executesp/`,
    ContractJson: JSON.stringify({ includeSchema: false, userTokenHeader: 'Authtoken', response: { resultSetsPath: '$.Table' } }),
    AuthType: 'None',
  };
  executeProcedureSingle.mockImplementation(async (name, params) => {
    const p = Object.fromEntries((params || []).map((x) => [x.name, x.value]));
    if (name === 'MobileCode_ProjectAppLogin_Get_sp') return appLogin;
    if (name === 'MobileCode_ProjectExecutionMode_Get_sp') return { ExecutionMode: execMode.ExecutionMode };
    if (name === 'MobileCode_ProjectExecutionMode_GetSecret_sp') return execMode;
    if (name === 'MobileCode_AppSession_Create_sp') {
      created.push(p);
      sessions.set(p.TokenHash.toString('hex'), { SessionID: 9, ProjectID: p.ProjectID, UserID: p.UserID, DeviceID: p.DeviceID, Environment: p.Environment, SessionState: 'ACTIVE', ApiTokenEncrypted: p.ApiTokenEncrypted });
      return { SessionID: 9, ExpiresAtUtc: '2026-11-20T18:00:00Z' };
    }
    if (name === 'MobileCode_AppSession_Validate_sp') return sessions.get(p.TokenHash.toString('hex')) || null;
    return null;
  });
  executeProcedure.mockImplementation(async (name) => (name === 'MobileCode_ProjectAllowedProcedure_List_sp' ? { recordsets: [ALLOWED] } : { recordsets: [[]] }));
});

const DEVICE = { deviceId: 'a1b2c3d4-e5f6-device', platform: 'android', appVersion: '1.0.0' };
const signIn = (loginid) => service.login(req(), 7, 'development', { ...DEVICE, parameters: { loginid, password: 'secret' } });
async function appCall(session, operationKey, parameters) {
  const r = req({ 'X-App-Session': session.token });
  r.appSession = await service.sessionFromRequest(r);
  return executeOperation({ environment: 'development', operationKey, parameters, projectId: 7 }, r);
}

// The sample request from the office API documentation (the app sends everything except userid).
const SAMPLE = {
  procedureName: PERMIT,
  parameters: {
    userid: 'M03188',
    ouid: '201',
    language: '1',
    permit_No: 'ALAPTW/000001/2026',
    violation_date: '2026-11-03',
    violation_time: '3:30:00 PM',
    violation_reason: 'Gshnsskskaj',
    remarks: 'Gshnsskskaj',
    location: 'CEMENTMILL-1',
    list_item_josn: 'test',
    Image_1: '1793698733556.jpeg',
  },
};

test('login returns the token from the user table: kept encrypted on the server, removed from what the app gets', async () => {
  const r = await signIn('M03188');
  // The login call: no user token yet; parameters as the app sent them; no device ID (not used by this API).
  expect(calls[0].body).toEqual({ procedureName: 'mobileapp_login_Sp', parameters: { loginid: 'M03188', password: 'secret' } });
  expect(calls[0].headers.authtoken).toBeUndefined();
  expect(r.session.userId).toBe('M03188');
  expect(r.resultSets[0].rows).toEqual([{ MsgCode: 0, MsgDesc: 'Welcome', EmpCode: 'M03188', EmpName: 'Test User' }]);
  expect(r.resultSets[0].columns).not.toContain('AuthToken');
  expect(JSON.stringify(r)).not.toContain(TOKEN);
  expect(created[0].ApiTokenEncrypted).toEqual(expect.any(String));
  expect(created[0].ApiTokenEncrypted).not.toContain(TOKEN);
});

test('every later call: header Authtoken = the user\'s token, body exactly like the office API sample', async () => {
  const { session } = await signIn('M03188');
  const { userid, ...fromApp } = SAMPLE.parameters;
  // The app cannot choose the user: a userid it sends is replaced by the signed-in user's.
  const out = await appCall(session, `2:dbo.${PERMIT}`, { ...fromApp, userid: 'M99999' });
  const call = calls[1];
  expect(call.path).toBe('/SIM/v1/executesp/');
  expect(call.headers.authtoken).toBe(TOKEN);
  expect(call.headers['content-type']).toBe('application/json');
  expect(call.body).toEqual(SAMPLE);
  expect(Object.keys(call.body)).toEqual(['procedureName', 'parameters']);
  expect(out.resultSets[0].rows[0].MsgDesc).toBe('Violation saved for ALAPTW/000001/2026');
});

test('user with no token yet: the token procedure issues one, then login continues and calls use it', async () => {
  const { session } = await signIn('M04000');
  expect(calls.map((c) => c.body.procedureName)).toEqual(['mobileapp_login_Sp', 'mobileapp_gettoken_Sp']);
  expect(calls[1].body).toEqual({ procedureName: 'mobileapp_gettoken_Sp', parameters: { userid: 'M04000' } });
  expect(calls[1].headers.authtoken).toBeUndefined();
  expect(session.userId).toBe('M04000');
  await appCall(session, `2:dbo.${PERMIT}`, { permit_No: 'P1' });
  expect(calls[2].headers.authtoken).toBe('eyJnew.M04000.sig');
});

test('no session is opened when no token can be had; wrong password still shows the API message', async () => {
  issueFails = true;
  await expect(signIn('M04000')).rejects.toMatchObject({ code: 'APP_LOGIN_NO_TOKEN', message: 'Your API token could not be issued: User is inactive Contact the administrator.' });
  appLogin.TokenOperationKey = null;
  await expect(signIn('M04000')).rejects.toThrow('did not return the user\'s API token (column "AuthToken"), and no token procedure is set');
  expect(created).toHaveLength(0);
  const refused = await service.login(req(), 7, 'development', { ...DEVICE, parameters: { loginid: 'M03188', password: 'bad' } });
  expect(refused.session).toBeNull();
  expect(refused.resultSets[0].rows[0].MsgDesc).toBe('Invalid user or password');
});

test('a session without a token (opened before this version) must sign in again; a token header without token column is reported', async () => {
  const { session } = await signIn('M03188');
  [...sessions.values()][0].ApiTokenEncrypted = null;
  await expect(appCall(session, `2:dbo.${PERMIT}`, {})).rejects.toMatchObject({ statusCode: 401, code: 'APP_SESSION_NO_TOKEN' });
  appLogin.TokenColumn = null;
  appLogin.TokenOperationKey = null;
  await expect(signIn('M03188')).rejects.toMatchObject({ code: 'APP_LOGIN_NO_TOKEN_COLUMN' });
});

test('the API refuses another user\'s token: its message reaches the app', async () => {
  const { session } = await signIn('M03188');
  userTokens.M03188 = 'eyJrotated';
  await expect(appCall(session, `2:dbo.${PERMIT}`, {})).rejects.toMatchObject({ statusCode: 403, code: 'GENERIC_API_UNAUTHORIZED' });
});

test('Preview / Test call use the saved test token; without one, no user header', async () => {
  const row = ALLOWED[2];
  // No test token saved: sent without Authtoken, so the office API refuses it (with its status).
  await expect(genericApi.executeAllowed(req(), 7, row, { permit_No: 'P1' }, 'Development', { identity: { userId: 'M03188', deviceId: 'PREVIEW-pm' } })).rejects.toThrow('HTTP 401');
  expect(calls[0].headers.authtoken).toBeUndefined();
  expect(calls[0].body.parameters).toEqual({ permit_No: 'P1', userid: 'M03188' });
  execMode.TestTokenEncrypted = encrypt(TOKEN);
  const ok = await genericApi.executeAllowed(req(), 7, row, { permit_No: 'P1' }, 'Development', { identity: { userId: 'M03188', deviceId: 'PREVIEW-pm' } });
  expect(calls[1].headers.authtoken).toBe(TOKEN);
  expect(ok.resultSets[0].rows[0].MsgCode).toBe(0);
});

test('projects without a token header keep the old behaviour (UserID / DeviceID, no extra header)', async () => {
  appLogin = { IsEnabled: true, LoginOperationKey: '2:dbo.mobileapp_login_Sp', UserIdColumn: 'EmpCode', SessionHours: 8 };
  execMode.ContractJson = JSON.stringify({ includeSchema: false, response: { resultSetsPath: '$.Table' } });
  const { session } = await signIn('M03188');
  expect(calls[0].body.parameters).toEqual({ loginid: 'M03188', password: 'secret', DeviceID: DEVICE.deviceId });
  expect(created[0].ApiTokenEncrypted).toBeNull();
  userTokens.M03188 = undefined;
  await appCall(session, '2:dbo.mobileapp_gettoken_Sp', {});
  expect(calls[1].body.parameters).toEqual({ UserID: 'M03188', DeviceID: DEVICE.deviceId });
  expect(calls[1].headers.authtoken).toBeUndefined();
});

test('the token header name is checked', () => {
  expect(normalizeContract({ userTokenHeader: 'Authtoken' }).userTokenHeader).toBe('Authtoken');
  expect(normalizeContract({}).userTokenHeader).toBe('');
  for (const bad of ['Authorization', 'Content-Type', 'Auth token', 'X:1']) expect(() => normalizeContract({ userTokenHeader: bad })).toThrow('User token header');
});

test('a sign-in refusal says which header was sent, without the missing-parameter hint and without signing anyone out', async () => {
  const row = ALLOWED[2];
  // No per-user header and no project sign-in: nothing sent.
  execMode.ContractJson = JSON.stringify({ includeSchema: false, response: { resultSetsPath: '$.Table', messagePath: '$.Message' } });
  await expect(genericApi.executeAllowed(req(), 7, row, {}, 'Development', {})).rejects.toMatchObject({
    statusCode: 403,
    code: 'GENERIC_API_UNAUTHORIZED',
    message: 'The company API refused the sign-in: "Invalid Authtoken". No sign-in header was sent: set "Sign-in to the Generic API" (e.g. API key header Authtoken) or "Per-user token" in Project > Execution Mode.',
  });
  // Per-user header set, Preview without a test token.
  execMode.ContractJson = JSON.stringify({ includeSchema: false, userTokenHeader: 'Authtoken', response: { resultSetsPath: '$.Table', messagePath: '$.Message' } });
  execMode.AuthType = 'ApiKey';
  execMode.AuthHeaderName = 'X-App';
  execMode.SecretEncrypted = encrypt('app-key');
  await expect(genericApi.executeAllowed(req(), 7, row, {}, 'Development', {})).rejects.toThrow('Sent: X-App. Preview / Test call sends no "Authtoken" without a test user\'s token');
  // A token the API does not accept.
  execMode.TestTokenEncrypted = encrypt('eyJwrong');
  const err = await genericApi.executeAllowed(req(), 7, row, { userid: 'M03188' }, 'Development', {}).catch((e) => e);
  expect(err.message).toBe('The company API refused the sign-in: "Invalid Authtoken". Sent: X-App, Authtoken. Check that the saved token is valid for this API and belongs to the signed-in user.');
  expect(err.message).not.toContain('eyJwrong');
  expect(err.message).not.toContain('Not sent');
});

test('"Please authenticate" with HTTP 200 and a false success flag is also a sign-in refusal', () => {
  const { normalizeResponse } = require('../../src/features/genericApi/genericApiContract');
  const c = normalizeContract({ response: { successPath: '$.status', successValue: 'true', messagePath: '$.message' } });
  expect(() => normalizeResponse(c, { statusCode: 200, data: { status: false, message: 'Please authenticate' } })).toThrow(expect.objectContaining({ code: 'GENERIC_API_UNAUTHORIZED', statusCode: 403 }));
  // A normal business message is not.
  expect(() => normalizeResponse(c, { statusCode: 200, data: { status: false, message: 'Permit not found' } })).toThrow(expect.objectContaining({ code: 'GENERIC_API_FAILED' }));
  expect(() => normalizeResponse(c, { statusCode: 400, data: { message: 'Please authenticate' } })).toThrow(expect.objectContaining({ code: 'GENERIC_API_UNAUTHORIZED' }));
});
