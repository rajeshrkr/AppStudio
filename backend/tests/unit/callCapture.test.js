'use strict';

/**
 * App call capture (App Monitor › call details): parameters always (masked), results in Development or while Full
 * capture is on (all users or one), sensitive names masked on the server, sizes capped, kept in their own file and
 * read back by correlation ID with the same access rules as the log list. Capture settings: Admin / PM only, validated.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-'));
process.env.RNLCS_LOG_DIR = LOG_DIR;
process.env.JWT_SECRET = 'unit-test-secret-value-at-least-32-characters';

const mockSettings = new Map(); // projectId -> row of MobileCode_ProjectLogSetting_Get_sp
const mockSaved = [];
const mockAssigned = new Set(['10:7', '20:7']); // PM 10 and Developer 20 on project 7
jest.mock('../../src/shared/db/procedureClient', () => {
  const actual = jest.requireActual('../../src/shared/db/procedureClient');
  const values = (params) => Object.fromEntries(params.map((p) => [p.name, p.value]));
  return {
    ...actual,
    executeProcedure: jest.fn(async () => ({ recordsets: [[]], rowsAffected: [0] })),
    executeProcedureSingle: jest.fn(async (name, params) => {
      const v = values(params);
      if (name === 'MobileCode_Access_Project_sp') return { Allowed: mockAssigned.has(`${v.UserID}:${v.ProjectID}`) };
      if (name === 'MobileCode_ProjectLogSetting_Get_sp') return mockSettings.get(v.ProjectID) || { ProjectID: v.ProjectID };
      if (name === 'MobileCode_ProjectLogSetting_Save_sp') {
        mockSaved.push(v);
        return { ProjectID: v.ProjectID, SensitiveFieldsJson: v.SensitiveFieldsJson };
      }
      return null;
    }),
  };
});

const express = require('express');
const request = require('supertest');
const { buildCapture, isSensitive, mask, MAX_BYTES } = require('../../src/shared/logging/callCapture');
const { append, read, readCapture } = require('../../src/shared/logging/fileMonitor');
const { recordCall } = require('../../src/features/appLog/callRecorder');
const captureSettings = require('../../src/features/appLog/captureSettingsService');
const { authenticate, signToken } = require('../../src/shared/security/authenticate');
const { errorHandler } = require('../../src/shared/errors/errorHandler');

const app = express();
app.use(express.json());
app.use('/api/monitor', authenticate, require('../../src/features/monitor/monitorRoutes'));
app.use(errorHandler);
const token = (userId, role) => `Bearer ${signToken({ userId, userName: `u${userId}`, displayName: `U${userId}`, role })}`;
const today = () => new Date().toISOString().slice(0, 10);

const RESULT = {
  resultSets: [{ columns: ['EmpCode', 'EmpName', 'Password'], rowCount: 2, rows: [{ EmpCode: 'E1', EmpName: 'Ravi', Password: 'x1' }, { EmpCode: 'E2', EmpName: 'Anu', Password: 'x2' }] }],
  outputParameters: { Token: 'abc' },
  returnValue: 0,
};
const call = (over = {}) => ({ environment: 'testing', operation: 'dbo.Emp_List', parameters: { '@BranchID': 4, '@OTP': '123456' }, result: RESULT, appUser: 'E1001', durationMs: 40, ...over });

beforeEach(() => {
  mockSettings.clear();
  mockSaved.length = 0;
  captureSettings.clearCache();
});

describe('masking', () => {
  test('sensitive names are masked, ordinary ones are not', () => {
    ['Password', '@UserPwd', 'otp_code', 'MPIN', 'Pin', 'AuthToken', 'x-api-key', 'AadhaarNo', 'aadhar_number', 'PAN', 'PanNo', 'CardNumber', 'AccountNo', 'CVV'].forEach((n) =>
      expect([n, isSensitive(n)]).toEqual([n, true]),
    );
    ['PinCode', 'Company', 'Pantry', 'EmpName', 'BranchID', 'Amount', 'Spinner'].forEach((n) => expect([n, isSensitive(n)]).toEqual([n, false]));
  });
  test('the project\'s own fields are masked too, nested values as well', () => {
    expect(isSensitive('MobileNo', ['mobileno'])).toBe(true);
    expect(mask({ a: { MobileNo: '98400', b: [{ Password: 'p', ok: 1 }] }, Empty: '' }, ['MobileNo'])).toEqual({ a: { MobileNo: '***', b: [{ Password: '***', ok: 1 }] }, Empty: '' });
  });
  test('long text is cut and prototype keys dropped', () => {
    const out = mask(JSON.parse('{"__proto__":{"x":1},"note":"' + 'a'.repeat(3000) + '"}'));
    expect(out.note.length).toBeLessThan(2100);
    expect(Object.prototype.hasOwnProperty.call(out, '__proto__')).toBe(false);
  });
});

describe('what is kept', () => {
  test('Development: parameters and results (masked)', () => {
    const c = buildCapture(call({ environment: 'development' }));
    expect(c.request.parameters).toEqual({ '@BranchID': 4, '@OTP': '***' });
    expect(c.response.resultSets[0].rows).toEqual([{ EmpCode: 'E1', EmpName: 'Ravi', Password: '***' }, { EmpCode: 'E2', EmpName: 'Anu', Password: '***' }]);
    expect(c.response.outputParameters).toEqual({ Token: '***' });
    expect(c.resultsKept).toBe('Development');
  });
  test('other environments: parameters and row counts only', () => {
    const c = buildCapture(call());
    expect(c.request.parameters['@BranchID']).toBe(4);
    expect(c.response).toBeNull();
    expect(c.rowCounts).toEqual([2]);
    expect(c.resultsKept).toBe('No');
  });
  test('Full capture keeps results until it ends, for every user or one', () => {
    const now = Date.now();
    const on = { fullCaptureUntilUtc: new Date(now + 60000).toISOString() };
    expect(buildCapture(call(), on, now).resultsKept).toBe('Full capture');
    expect(buildCapture(call(), { fullCaptureUntilUtc: new Date(now - 1).toISOString() }, now).response).toBeNull();
    expect(buildCapture(call(), { ...on, fullCaptureAppUser: 'e1001' }, now).response).not.toBeNull();
    expect(buildCapture(call(), { ...on, fullCaptureAppUser: 'E2002' }, now).response).toBeNull();
  });
  test('errors are kept with the parameters', () => {
    const c = buildCapture(call({ result: null, error: { code: 'SQL_50001', message: 'Branch is closed.' } }));
    expect(c.error).toEqual({ code: 'SQL_50001', message: 'Branch is closed.' });
    expect(c.request.parameters['@OTP']).toBe('***');
  });
  test('first 50 rows; the whole capture stays under the size limit', () => {
    const rows = Array.from({ length: 400 }, (_, i) => ({ Id: i, Text: 'x'.repeat(1500) }));
    const c = buildCapture(call({ environment: 'development', result: { resultSets: [{ rows, rowCount: 400 }] } }));
    expect(c.response.resultSets[0].rowCount).toBe(400);
    expect(c.response.resultSets[0].truncated).toBe(true);
    expect(c.response.resultSets[0].rows.length).toBeLessThanOrEqual(50);
    expect(Buffer.byteLength(JSON.stringify(c))).toBeLessThanOrEqual(MAX_BYTES);
  });
});

describe('stored with the log entry, read back by correlation ID', () => {
  test('recordCall uses the project settings; the capture goes to its own file and the log line is flagged', async () => {
    mockSettings.set(7, { ProjectID: 7, FullCaptureUntilUtc: new Date(Date.now() + 3600000), SensitiveFieldsJson: '["EmpName"]' });
    const req = { correlationId: 'corr-0001', monitorProjectId: 7 };
    await recordCall(req, call());
    expect(req.monitorCapture.response.resultSets[0].rows[0]).toEqual({ EmpCode: 'E1', EmpName: '***', Password: '***' });
    append({ kind: 'app', projectId: 7, userId: 20, correlationId: 'corr-0001', method: 'POST', path: '/api/gateway/x', statusCode: 200, durationMs: 40, appUser: 'E1001', capture: req.monitorCapture });
    const line = read({ kind: 'app', projectId: 7, date: today() }).find((r) => r.correlationId === 'corr-0001');
    expect(line).toMatchObject({ captured: true, operation: 'dbo.Emp_List', appUser: 'E1001' });
    expect(line.capture).toBeUndefined();
    expect(JSON.stringify(line)).not.toContain('Ravi');
    expect(readCapture({ projectId: 7, correlationId: 'corr-0001', date: today() }).capture.request.parameters['@BranchID']).toBe(4);
  });
  test('a failed settings read keeps results off', async () => {
    const { executeProcedureSingle } = require('../../src/shared/db/procedureClient');
    executeProcedureSingle.mockImplementationOnce(async () => {
      throw new Error('db down');
    });
    const req = { correlationId: 'corr-0002', monitorProjectId: 9 };
    await recordCall(req, call());
    expect(req.monitorCapture.response).toBeNull();
  });
  test('call details: project team only; a Developer only their own calls', async () => {
    const get = (auth, id = 'corr-0001', projectId = 7) => request(app).get(`/api/monitor/calls/${id}`).query({ projectId, date: today() }).set('Authorization', auth);
    const pm = await get(token(10, 'Project Manager'));
    expect(pm.status).toBe(200);
    expect(pm.body).toMatchObject({ correlationId: 'corr-0001', operation: 'dbo.Emp_List', resultsKept: 'Full capture' });
    expect((await get(token(1, 'Admin'))).status).toBe(200);
    expect((await get(token(20, 'Developer'))).status).toBe(200); // the entry was written with userId 20
    expect((await get(token(10, 'Developer'))).status).toBe(404); // a Developer on the project, but not their call
  });
  test('unknown correlation ID or another project: not found / forbidden', async () => {
    expect((await request(app).get('/api/monitor/calls/nope-1').query({ projectId: 7, date: today() }).set('Authorization', token(10, 'Project Manager'))).status).toBe(404);
    expect((await request(app).get('/api/monitor/calls/corr-0001').query({ projectId: 8, date: today() }).set('Authorization', token(10, 'Project Manager'))).status).toBe(403);
  });
});

describe('capture settings', () => {
  const put = (auth, body) => request(app).put('/api/monitor/capture-settings/7').set('Authorization', auth).send(body);
  test('the PM starts Full capture for one user; the change is saved through the procedure', async () => {
    const res = await put(token(10, 'Project Manager'), { action: 'StartFull', minutes: 120, appUser: ' E1001 ' });
    expect(res.status).toBe(200);
    expect(mockSaved[0]).toMatchObject({ ProjectID: 7, Action: 'StartFull', Minutes: 120, AppUser: 'E1001', UpdatedBy: 10 });
    expect(res.body.defaultRules.contains).toContain('password');
  });
  test('sensitive fields are checked and saved as a JSON list', async () => {
    expect((await put(token(10, 'Project Manager'), { action: 'SetFields', sensitiveFields: ['MobileNo', 'Emp Salary'] })).status).toBe(400);
    const res = await put(token(10, 'Project Manager'), { action: 'SetFields', sensitiveFields: ['MobileNo', 'MobileNo', '@Salary'] });
    expect(res.status).toBe(200);
    expect(JSON.parse(mockSaved[0].SensitiveFieldsJson)).toEqual(['MobileNo', '@Salary']);
  });
  test('limits and roles', async () => {
    expect((await put(token(10, 'Project Manager'), { action: 'StartFull', minutes: 2000 })).status).toBe(400);
    expect((await put(token(10, 'Project Manager'), { action: 'Wipe' })).status).toBe(400);
    expect((await put(token(20, 'Developer'), { action: 'StopFull' })).status).toBe(403);
    expect((await put(token(11, 'Project Manager'), { action: 'StopFull' })).status).toBe(403); // not on the project
    expect(mockSaved).toHaveLength(0);
  });
  test('the team reads the settings', async () => {
    mockSettings.set(7, { ProjectID: 7, FullCaptureUntilUtc: new Date('2030-01-01T00:00:00Z'), FullCaptureAppUser: 'E1001', FullCaptureByName: 'pm1', SensitiveFieldsJson: '["MobileNo"]' });
    const res = await request(app).get('/api/monitor/capture-settings/7').set('Authorization', token(20, 'Developer'));
    expect(res.body).toMatchObject({ fullCaptureUntilUtc: '2030-01-01T00:00:00.000Z', fullCaptureAppUser: 'E1001', fullCaptureBy: 'pm1', sensitiveFields: ['MobileNo'] });
  });
});
