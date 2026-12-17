'use strict';

/**
 * Generic API execution end to end against a local HTTP server: settings from the procedures (mocked), the allowed
 * list, the request body and credential header, the normalized reply, the host rules and the gateway route.
 */
const http = require('node:http');

jest.mock('../../src/shared/db/procedureClient', () => ({
  executeProcedure: jest.fn(),
  executeProcedureSingle: jest.fn(),
  param: { int: (name, value) => ({ name, value }), nvarchar: (name, value) => ({ name, value }), bit: (name, value) => ({ name, value }) },
}));
jest.mock('../../src/shared/security/projectAccess', () => ({ checkProject: jest.fn().mockResolvedValue(true) }));

process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY = 'k'.repeat(40);
const { executeProcedure, executeProcedureSingle } = require('../../src/shared/db/procedureClient');
const { encrypt } = require('../../src/features/apiEndpoints/apiCredentialService');
const genericApi = require('../../src/features/genericApi/genericApiService');
const { executeOperation } = require('../../src/features/gateway/executionService');

let server;
let port;
let last;
let reply = { status: 200, body: { resultSets: [[{ MsgCode: 0, MsgDesc: 'OK', CertTitle: 'CERT/1' }]], returnValue: 0 } };
const req = { correlationId: 't1', user: { userId: 4, role: 'Developer' } };
const ALLOWED = [{ AllowedProcedureID: 11, ConnectionID: 2, SchemaName: 'dbo', ProcedureName: 'Cert_Get_sp' }];

beforeAll(async () => {
  server = http.createServer((r, res) => {
    let body = '';
    r.on('data', (c) => (body += c));
    r.on('end', () => {
      last = { method: r.method, url: r.url, headers: r.headers, body: JSON.parse(body || '{}') };
      res.writeHead(reply.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

function settings(extra = {}) {
  return {
    ExecutionMode: 'GENERIC_API',
    GenericApiUrlDev: `http://127.0.0.1:${port}/api/execute`,
    GenericApiUrlTest: null,
    GenericApiUrlProd: 'https://erp.example.org/api/execute',
    ContractJson: JSON.stringify({ parametersStyle: 'array', parameterPrefix: '@', extraFields: { appCode: 'MOBILE' } }),
    AuthType: 'ApiKey',
    AuthHeaderName: 'X-API-Key',
    UsernameEncrypted: null,
    SecretEncrypted: encrypt('secret-123'),
    ...extra,
  };
}
beforeEach(() => {
  jest.clearAllMocks();
  process.env.RNLCS_GENERIC_API_ALLOWED_HOSTS = '127.0.0.1';
  reply = { status: 200, body: { resultSets: [[{ MsgCode: 0, MsgDesc: 'OK', CertTitle: 'CERT/1' }]], returnValue: 0 } };
  executeProcedureSingle.mockImplementation(async (name) => {
    if (name === 'MobileCode_ProjectExecutionMode_GetSecret_sp') return settings();
    if (name === 'MobileCode_ProjectExecutionMode_Get_sp') return { ExecutionMode: 'GENERIC_API' };
    return null;
  });
  executeProcedure.mockImplementation(async (name) => {
    if (name === 'MobileCode_ProjectAllowedProcedure_List_sp') return { recordsets: [ALLOWED] };
    return { recordsets: [[]] };
  });
});

test('sends the mapped body with the API key header and returns the normalized reply', async () => {
  const r = await genericApi.executeAllowed(req, 7, ALLOWED[0], { CertID: 5, ApproverCode: 'M01625' }, 'Development');
  expect(last.method).toBe('POST');
  expect(last.url).toBe('/api/execute');
  expect(last.headers['x-api-key']).toBe('secret-123');
  expect(last.body).toEqual({
    appCode: 'MOBILE',
    procedureName: 'dbo.Cert_Get_sp',
    parameters: [
      { name: '@CertID', value: 5 },
      { name: '@ApproverCode', value: 'M01625' },
    ],
  });
  expect(r.resultSets[0].rows[0]).toMatchObject({ MsgCode: 0, CertTitle: 'CERT/1' });
  expect(r).toMatchObject({ returnValue: 0, httpStatus: 200 });
});

test('the API error message reaches the screen; bad inputs are refused before the call', async () => {
  reply = { status: 400, body: { message: 'Procedure not permitted for this app' } };
  await expect(genericApi.executeAllowed(req, 7, ALLOWED[0], {}, 'Development')).rejects.toThrow('Procedure not permitted for this app');
  await expect(genericApi.executeAllowed(req, 7, ALLOWED[0], { 'Bad Name': 1 }, 'Development')).rejects.toThrow('Invalid parameter name');
  await expect(genericApi.executeAllowed(req, 7, ALLOWED[0], { X: { a: 1 } }, 'Development')).rejects.toThrow('must be text');
});

test('internal hosts need the allow-list; a missing environment URL is reported', async () => {
  process.env.RNLCS_GENERIC_API_ALLOWED_HOSTS = '';
  await expect(genericApi.executeAllowed(req, 7, ALLOWED[0], {}, 'Development')).rejects.toThrow('RNLCS_GENERIC_API_ALLOWED_HOSTS');
  await expect(genericApi.executeAllowed(req, 7, ALLOWED[0], {}, 'Testing')).rejects.toThrow('Set the Generic API URL for Testing');
});

test('a project in Direct SP mode is not sent to the Generic API', async () => {
  await expect(genericApi.executeAllowed(req, 7, ALLOWED[0], {}, 'Development', { settings: settings({ ExecutionMode: 'DIRECT_SP' }) })).rejects.toThrow('does not use the Generic API');
});

describe('gateway (generated app)', () => {
  test('a project procedure key runs through the Generic API when it is on the allowed list', async () => {
    const r = await executeOperation({ environment: 'development', operationKey: '2:dbo.Cert_Get_sp', parameters: { CertID: 5 }, projectId: 7 }, req);
    expect(r).toMatchObject({ operationKey: '2:dbo.Cert_Get_sp', returnValue: 0 });
    expect(r.resultSets[0].rows[0].CertTitle).toBe('CERT/1');
    expect(last.body.procedureName).toBe('dbo.Cert_Get_sp');
  });

  test('not allowed, no sign-in, or another execution mode: refused', async () => {
    await expect(executeOperation({ environment: 'development', operationKey: '2:dbo.Other_sp', parameters: {}, projectId: 7 }, req)).rejects.toThrow('not mapped to this project');
    await expect(executeOperation({ environment: 'development', operationKey: '2:dbo.Cert_Get_sp', parameters: {}, projectId: 7 }, { correlationId: 'x' })).rejects.toThrow('Sign in to the app first.');
    executeProcedureSingle.mockImplementation(async (name) => (name === 'MobileCode_ProjectExecutionMode_Get_sp' ? { ExecutionMode: 'DIRECT_SP' } : null));
    await expect(executeOperation({ environment: 'development', operationKey: '2:dbo.Cert_Get_sp', parameters: {}, projectId: 7 }, req)).rejects.toThrow('Unknown operation');
  });
});

describe('unreachable API: the reason is named', () => {
  const run = (url) => genericApi.executeAllowed(req, 7, ALLOWED[0], {}, 'Development', { settings: settings({ GenericApiUrlDev: url }) });

  test('nothing listening on the port', async () => {
    const free = http.createServer();
    await new Promise((r) => free.listen(0, '127.0.0.1', r));
    const p = free.address().port;
    await new Promise((r) => free.close(r));
    const e = await run(`http://127.0.0.1:${p}/api/execute`).catch((x) => x);
    expect(e.message).toMatch(new RegExp(`127.0.0.1:${p} refused the connection`));
    expect(e.technical).toMatchObject({ source: 'Generic API', procedure: 'dbo.Cert_Get_sp', driverCode: 'ECONNREFUSED' });
  });

  test('https URL on an http port, and an untrusted company certificate', async () => {
    const e = await run(`https://127.0.0.1:${port}/api/execute`).catch((x) => x);
    expect(e.message).toMatch(/did not answer with HTTPS|closed the connection/);
    const { reasonFor } = require('../../src/shared/errors/networkErrors');
    const u = new URL('https://unify.example.co.in/api/execute');
    expect(reasonFor({ code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' }, u)).toMatch(/NODE_EXTRA_CA_CERTS/);
    expect(reasonFor({ code: 'SELF_SIGNED_CERT_IN_CHAIN' }, u)).toMatch(/company \/ internal certificate/);
    expect(reasonFor({ code: 'ETIMEDOUT' }, u)).toMatch(/firewall/);
    expect(reasonFor({ code: 'CERT_HAS_EXPIRED' }, u)).toMatch(/expired/);
  });
});

describe('a call that fails names the parameters that were not sent', () => {
  test('time-out: sent and missing parameter names are added (names only)', async () => {
    const conn = require('../../src/features/projects/projectSqlConnectionService');
    const spy = jest.spyOn(conn, 'describeProcedure').mockResolvedValue([
      { name: 'ApproverCode', isOutput: false },
      { name: 'Password', isOutput: false },
      { name: 'NewID', isOutput: true },
    ]);
    reply = { status: 500, body: { message: 'Internal error' } };
    const e = await genericApi.executeAllowed(req, 7, { ...ALLOWED[0] }, { ApproverCode: 'M01625' }, 'Development').catch((x) => x);
    expect(e.message).toBe("Internal error Sent: ApproverCode. Not sent: Password — the procedure fails without a value unless it has a default. Map it in the screen's data source inputs.");
    expect(e.message).not.toContain('M01625');
    spy.mockRestore();
  });
});
