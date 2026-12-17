'use strict';

/**
 * App sign-in (Increment 90): the company login decides the user; the Studio server opens a session and fills
 * @UserID / @DeviceID in every later call. Values the app sends for them are ignored.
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
const service = require('../../src/features/appSession/appSessionService');
const { executeOperation } = require('../../src/features/gateway/executionService');

let server;
let port;
let calls;
let reply;
const ALLOWED = [
  { AllowedProcedureID: 1, ConnectionID: 2, SchemaName: 'dbo', ProcedureName: 'Approver_Login_sp' },
  { AllowedProcedureID: 2, ConnectionID: 2, SchemaName: 'dbo', ProcedureName: 'Cert_List_sp' },
];
const sessions = new Map(); // hash hex -> row
let created;
const req = (headers = {}) => ({ correlationId: 't', user: null, get: (h) => headers[h] || headers[h.toLowerCase()] || undefined });

beforeAll(async () => {
  server = http.createServer((r, res) => {
    let body = '';
    r.on('data', (c) => (body += c));
    r.on('end', () => {
      calls.push(JSON.parse(body || '{}'));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply()));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  jest.clearAllMocks();
  calls = [];
  created = [];
  sessions.clear();
  process.env.RNLCS_GENERIC_API_ALLOWED_HOSTS = '127.0.0.1';
  reply = () => ({ Recordset1: [{ MsgCode: 0, MsgDesc: 'Welcome', ApproverCode: 'M01625', ApproverName: 'MUTHUSAMY P' }] });
  executeProcedureSingle.mockImplementation(async (name, params) => {
    const p = Object.fromEntries((params || []).map((x) => [x.name, x.value]));
    if (name === 'MobileCode_ProjectAppLogin_Get_sp') return { IsEnabled: true, LoginOperationKey: '2:dbo.Approver_Login_sp', UserIdColumn: 'approvercode', SessionHours: 8 };
    if (name === 'MobileCode_ProjectExecutionMode_Get_sp') return { ExecutionMode: 'GENERIC_API' };
    if (name === 'MobileCode_ProjectExecutionMode_GetSecret_sp')
      return { ExecutionMode: 'GENERIC_API', GenericApiUrlDev: `http://127.0.0.1:${port}/api/execute`, ContractJson: '{}', AuthType: 'None' };
    if (name === 'MobileCode_AppSession_Create_sp') {
      created.push(p);
      sessions.set(p.TokenHash.toString('hex'), { SessionID: 9, ProjectID: p.ProjectID, UserID: p.UserID, DeviceID: p.DeviceID, Environment: p.Environment, SessionState: 'ACTIVE' });
      return { SessionID: 9, ExpiresAtUtc: '2026-11-17T03:00:00Z' };
    }
    if (name === 'MobileCode_AppSession_Validate_sp') return sessions.get(p.TokenHash.toString('hex')) || null;
    if (name === 'MobileCode_AppSession_Revoke_sp') return { SignedOut: 1 };
    return null;
  });
  executeProcedure.mockImplementation(async (name) => (name === 'MobileCode_ProjectAllowedProcedure_List_sp' ? { recordsets: [ALLOWED] } : { recordsets: [[]] }));
});

const DEVICE = { deviceId: 'a1b2c3d4-e5f6-device', platform: 'android', appVersion: '1.0.0' };

test('login: the company login says OK -> session for the user ID it returned; only the token hash is stored', async () => {
  const r = await service.login(req(), 7, 'development', { ...DEVICE, parameters: { ApproverCode: 'M01625', Password: 'x', UserID: 'hacker' } });
  expect(calls[0].parameters).toEqual({ ApproverCode: 'M01625', Password: 'x', DeviceID: DEVICE.deviceId });
  expect(r.resultSets[0].rows[0].MsgDesc).toBe('Welcome');
  expect(r.session).toMatchObject({ userId: 'M01625' });
  expect(r.session.token).toMatch(/^rnas_[A-Za-z0-9_-]{40,}$/);
  expect(created[0]).toMatchObject({ ProjectID: 7, UserID: 'M01625', DeviceID: DEVICE.deviceId, Environment: 'development', SessionHours: 8 });
  expect(Buffer.isBuffer(created[0].TokenHash) && created[0].TokenHash.length).toBe(32);
  expect(JSON.stringify(created[0])).not.toContain(r.session.token);
});

test('login refused (MsgCode 1): no session, the message reaches the app; missing user column is reported', async () => {
  reply = () => ({ Recordset1: [{ MsgCode: 1, MsgDesc: 'User not found' }] });
  const r = await service.login(req(), 7, 'development', { ...DEVICE, parameters: { ApproverCode: 'X' } });
  expect(r.session).toBeNull();
  expect(created).toHaveLength(0);
  reply = () => ({ Recordset1: [{ MsgCode: 0, MsgDesc: 'OK', Name: 'A' }] });
  await expect(service.login(req(), 7, 'development', { ...DEVICE, parameters: {} })).rejects.toThrow('did not return the user ID column "approvercode"');
  await expect(service.login(req(), 7, 'development', { deviceId: 'short', parameters: {} })).rejects.toThrow('valid device ID');
});

test('every app call: UserID and DeviceID come from the session, not from the app', async () => {
  const { session } = await service.login(req(), 7, 'development', { ...DEVICE, parameters: { ApproverCode: 'M01625', Password: 'x' } });
  reply = () => ({ Recordset1: [{ CertID: 1 }] });
  const r1 = req({ 'X-App-Session': session.token });
  r1.appSession = await service.sessionFromRequest(r1);
  const out = await executeOperation({ environment: 'development', operationKey: '2:dbo.Cert_List_sp', parameters: { Status: 'P', UserID: 'M99999', deviceId: 'other' }, projectId: 7 }, r1);
  expect(calls[1].parameters).toEqual({ Status: 'P', UserID: 'M01625', DeviceID: DEVICE.deviceId });
  expect(out.resultSets[0].rows).toEqual([{ CertID: 1 }]);
});

test('no session, expired, signed out, blocked device, other project or environment: refused with a clear message', async () => {
  await expect(executeOperation({ environment: 'development', operationKey: '2:dbo.Cert_List_sp', parameters: {}, projectId: 7 }, req())).rejects.toMatchObject({ statusCode: 401, message: 'Sign in to the app first.' });
  await expect(service.sessionFromRequest(req({ 'X-App-Session': 'rnas_unknown' }))).rejects.toMatchObject({ statusCode: 401, code: 'APP_SESSION_INVALID' });
  const { session } = await service.login(req(), 7, 'development', { ...DEVICE, parameters: {} });
  const row = [...sessions.values()][0];
  for (const [state, code, status] of [['EXPIRED', 'APP_SESSION_EXPIRED', 401], ['SIGNED_OUT', 'APP_SESSION_SIGNED_OUT', 401], ['DEVICE_BLOCKED', 'APP_DEVICE_BLOCKED', 403]]) {
    row.SessionState = state;
    await expect(service.sessionFromRequest(req({ 'X-App-Session': session.token }))).rejects.toMatchObject({ code, statusCode: status });
  }
  row.SessionState = 'ACTIVE';
  const r2 = req({ 'X-App-Session': session.token });
  r2.appSession = await service.sessionFromRequest(r2);
  await expect(executeOperation({ environment: 'development', operationKey: '2:dbo.Cert_List_sp', parameters: {}, projectId: 8 }, r2)).rejects.toThrow('belongs to another app');
  await expect(executeOperation({ environment: 'testing', operationKey: '2:dbo.Cert_List_sp', parameters: {}, projectId: 7 }, r2)).rejects.toThrow('another environment');
  await expect(executeOperation({ environment: 'development', operationKey: '2:dbo.Other_sp', parameters: {}, projectId: 7 }, r2)).rejects.toThrow('not mapped to this project');
});

test('sign-in not set up, logout', async () => {
  executeProcedureSingle.mockImplementationOnce(async () => null);
  await expect(service.login(req(), 7, 'development', { ...DEVICE, parameters: {} })).rejects.toMatchObject({ code: 'APP_LOGIN_NOT_SET' });
  expect(await service.logout(req({ 'X-App-Session': 'rnas_abc' }))).toEqual({ signedOut: 1 });
  expect(await service.logout(req())).toEqual({ signedOut: 0 });
});
