'use strict';

/**
 * Execution Mode: how installed apps reach the Generic API (STUDIO / DIRECT), and the export input for DIRECT:
 * no shared key may go into an APK.
 */
process.env.JWT_SECRET = 'unit-test-secret-value-at-least-32-characters';

const mockSaved = [];
let mockRow = null;
let mockLogin = null;
jest.mock('../../src/shared/db/procedureClient', () => {
  const actual = jest.requireActual('../../src/shared/db/procedureClient');
  const values = (params) => Object.fromEntries(params.map((p) => [p.name, p.value]));
  return {
    ...actual,
    executeProcedure: jest.fn(async () => ({ recordsets: [[]] })),
    executeProcedureSingle: jest.fn(async (name, params) => {
      if (name === 'MobileCode_Access_Project_sp') return { Allowed: true };
      if (name === 'MobileCode_ProjectExecutionMode_Get_sp') return mockRow;
      if (name === 'MobileCode_ProjectAppLogin_Get_sp') return mockLogin;
      if (name === 'MobileCode_ProjectExecutionMode_Save_sp') {
        mockSaved.push(values(params));
        return { Saved: true };
      }
      return null;
    }),
  };
});
jest.mock('../../src/shared/security/projectAccess', () => ({ checkProject: jest.fn(async () => true) }));

const express = require('express');
const request = require('supertest');
const { authenticate, signToken } = require('../../src/shared/security/authenticate');
const { errorHandler } = require('../../src/shared/errors/errorHandler');

const app = express();
app.use(express.json());
app.use('/api/projects/:projectId/execution-mode', authenticate, require('../../src/features/projects/projectExecutionModeRoutes'));
app.use(errorHandler);
const pm = `Bearer ${signToken({ userId: 10, userName: 'pm', displayName: 'PM', role: 'Project Manager' })}`;
const put = (body) => request(app).put('/api/projects/12/execution-mode').set('Authorization', pm).send(body);
const BASE = { mode: 'GENERIC_API', genericApiUrlDev: 'http://172.16.10.50:8080/api/sp', genericApiUrlTest: '', genericApiUrlProd: 'https://unify.example.in/api/sp', authType: 'None' };

beforeEach(() => {
  mockSaved.splice(0);
  mockRow = { ExecutionMode: 'DIRECT_SP', AppConnection: 'STUDIO', AuthType: 'None', ContractJson: null };
  mockLogin = null;
});

test('GET returns the connection; PUT saves DIRECT for Generic API without a shared key', async () => {
  const g = await request(app).get('/api/projects/12/execution-mode').set('Authorization', pm);
  expect(g.body.appConnection).toBe('STUDIO');
  const r = await put({ ...BASE, appConnection: 'DIRECT' });
  expect(r.body).toEqual({ saved: true, mode: 'GENERIC_API', appConnection: 'DIRECT' });
  expect(mockSaved[0]).toMatchObject({ AppConnection: 'DIRECT', AuthType: 'None' });
});

test('DIRECT with a shared key is refused; an unknown value is refused; not sent keeps the saved one', async () => {
  const r = await put({ ...BASE, appConnection: 'DIRECT', authType: 'ApiKey', authHeaderName: 'X-API-Key', secret: 'k-1' });
  expect(r.status).toBe(400);
  expect(r.body.error.message).toMatch(/cannot use a shared key \(it would be inside the APK\)/);
  expect((await put({ ...BASE, appConnection: 'SIDEWAYS' })).status).toBe(400);
  mockRow = { ...mockRow, AppConnection: 'DIRECT' };
  await put({ mode: 'DIRECT_SP' });
  expect(mockSaved[mockSaved.length - 1].AppConnection).toBe('DIRECT');
  expect(mockSaved).toHaveLength(1);
});

test('export input: directApi only for Generic API + DIRECT, with the sign-in details; a shared key stops the export', async () => {
  const { directApiInput } = require('../../src/features/designs/designService');
  const loginRow = { LoginOperationKey: '2:dbo.Login_sp', SessionHours: 12, UserIdColumn: 'UserID', TokenColumn: 'ApiToken', TokenOperationKey: null, UserIdParameter: 'UserID', DeviceIdParameter: 'DeviceID' };
  const appLogin = () => ({ operationKey: '2:dbo.Login_sp', sessionHours: 12 });
  mockRow = { ExecutionMode: 'GENERIC_API', AppConnection: 'STUDIO', AuthType: 'None', ContractJson: null };
  expect(await directApiInput(12, {}, loginRow, appLogin())).toBeNull();
  mockRow = { ...mockRow, AppConnection: 'DIRECT', GenericApiUrlDev: 'http://172.16.10.50:8080/api/sp', GenericApiUrlProd: 'https://unify.example.in/api/sp', ContractJson: JSON.stringify({ userTokenHeader: 'Authtoken' }) };
  const login = appLogin();
  const d = await directApiInput(12, {}, loginRow, login);
  expect(d.urls).toEqual({ development: 'http://172.16.10.50:8080/api/sp', testing: null, production: 'https://unify.example.in/api/sp' });
  expect(d.contract).toMatchObject({ method: 'POST', procedureField: 'procedureName', userTokenHeader: 'Authtoken' });
  expect(login).toEqual({ operationKey: '2:dbo.Login_sp', sessionHours: 12, userIdColumn: 'UserID', tokenColumn: 'ApiToken', tokenOperationKey: '', userIdParameter: 'UserID', deviceIdParameter: 'DeviceID' });
  expect(JSON.stringify(d)).not.toMatch(/Secret|Encrypted/);
  mockRow = { ...mockRow, AuthType: 'ApiKey' };
  await expect(directApiInput(12, {}, loginRow, appLogin())).rejects.toThrow(/cannot use a shared key/);
  mockRow = { ...mockRow, AuthType: 'None', ExecutionMode: 'DIRECT_SP' };
  expect(await directApiInput(12, {}, loginRow, appLogin())).toBeNull();
});
