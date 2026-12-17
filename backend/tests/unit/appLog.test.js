'use strict';

/**
 * App log: installed apps (Direct SP and Generic API alike) send the errors that never reached the server.
 * Accepted only for a real project (exists, not Inactive, matching Android package); written to App Monitor's store
 * under that project; only the allowed fields are kept; a resent entry is written once.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'applog-'));
process.env.RNLCS_LOG_DIR = LOG_DIR;
process.env.JWT_SECRET = 'test-only-secret-value-at-least-32-characters';
process.env.RATE_LIMIT_APP_LOG_PER_MINUTE = '1000';

jest.mock('../../src/shared/db/procedureClient', () => {
  const actual = jest.requireActual('../../src/shared/db/procedureClient');
  return { ...actual, executeProcedure: jest.fn(), executeProcedureSingle: jest.fn() };
});

const request = require('supertest');
const { executeProcedureSingle } = require('../../src/shared/db/procedureClient');
const { createApp } = require('../../src/app');
const service = require('../../src/features/appLog/appLogService');
const { read } = require('../../src/shared/logging/fileMonitor');

const PROJECTS = {
  7: { ProjectID: 7, Status: 'Active', AndroidPackage: 'com.tet.workpermit' },
  8: { ProjectID: 8, Status: 'Inactive', AndroidPackage: null },
  9: { ProjectID: 9, Status: 'Draft', AndroidPackage: null },
};
const app = createApp();
const today = () => new Date().toISOString().slice(0, 10);
const entry = (over = {}) => ({
  id: `R${Math.random().toString(16).slice(2, 10)}`,
  at: new Date().toISOString(),
  type: 'network',
  screen: '/permits',
  message: 'Unable to reach the server. Check your connection.',
  path: '/api/gateway/environments/development/operations/permitList/executions',
  durationMs: 1200,
  ...over,
});
const send = (projectId, body) => request(app).post(`/api/app/${projectId}/logs`).send(body);

beforeEach(() => {
  service.reset();
  executeProcedureSingle.mockReset();
  executeProcedureSingle.mockImplementation(async (name, params) => {
    if (name === 'MobileCode_AppLog_CheckProject_sp') return PROJECTS[params.find((p) => p.name === 'ProjectID').value] || null;
    if (name === 'MobileCode_AppSession_Validate_sp') return null;
    return null;
  });
});
afterAll(() => fs.rmSync(LOG_DIR, { recursive: true, force: true }));

describe('POST /api/app/:projectId/logs', () => {
  test('a real project: entries land in App Monitor under the project, with the app fields and the Ref', async () => {
    const e = entry({ type: 'timeout', message: 'The server did not respond in time.' });
    const res = await send(7, { environment: 'production', appVersion: '1.4.0', packageName: 'com.tet.workpermit', platform: 'android', entries: [e] });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ accepted: 1, duplicates: 0 });
    const rows = read({ kind: 'app', projectId: 7, date: today() });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      source: 'app', level: 'error', projectId: 7, correlationId: e.id, eventType: 'timeout', screen: '/permits',
      errorCode: 'APP_TIMEOUT', errorMessage: 'The server did not respond in time.', appVersion: '1.4.0', environment: 'production', platform: 'android', durationMs: 1200,
    });
    // App errors count as errors in the Status filter.
    expect(read({ kind: 'app', projectId: 7, date: today(), status: 'error' })).toHaveLength(1);
    expect(read({ kind: 'app', projectId: 7, date: today(), status: 'success' })).toHaveLength(0);
  });

  test('unknown, inactive or wrong-package apps are refused; a Draft project (in development) may log', async () => {
    expect((await send(404, { entries: [entry()] })).status).toBe(404);
    expect((await send(8, { entries: [entry()] })).status).toBe(403);
    expect((await send(7, { packageName: 'com.other.app', entries: [entry()] })).status).toBe(403);
    expect((await send(9, { entries: [entry()] })).status).toBe(202);
    expect(read({ kind: 'app', projectId: 404, date: today() })).toEqual([]);
    expect(read({ kind: 'app', projectId: 8, date: today() })).toEqual([]);
  });

  test('only the allowed fields are kept; bad entries are refused', async () => {
    const e = { ...entry(), parameters: { Password: 'secret' }, token: 'abc', userId: 1 };
    expect((await send(9, { entries: [e], authToken: 'x' })).status).toBe(202);
    const text = fs.readFileSync(path.join(LOG_DIR, 'AppMonitor', 'Project_9', `${today()}.log`), 'utf8');
    expect(text).not.toMatch(/secret|abc|authToken|Password/);
    expect((await send(9, { entries: [] })).status).toBe(400);
    expect((await send(9, { entries: [entry({ type: 'sql' })] })).status).toBe(400);
    expect((await send(9, { entries: [entry({ at: '2020-01-01T00:00:00Z' })] })).status).toBe(400);
    expect((await send(9, { entries: [entry({ path: 'https://evil/x?a=1' })] })).status).toBe(400);
    expect((await send(9, { entries: Array.from({ length: 51 }, () => entry()) })).status).toBe(400);
  });

  test('an entry sent again (retry after a lost reply) is written once; the project check is cached', async () => {
    const e = entry();
    expect((await send(7, { entries: [e] })).body).toEqual({ accepted: 1, duplicates: 0 });
    expect((await send(7, { entries: [e, entry()] })).body).toEqual({ accepted: 1, duplicates: 1 });
    const checks = executeProcedureSingle.mock.calls.filter(([name]) => name === 'MobileCode_AppLog_CheckProject_sp');
    expect(checks).toHaveLength(1);
  });

  test('the upload itself is not logged as a separate request', async () => {
    const before = read({ kind: 'studio', date: today() }).length;
    await send(9, { entries: [entry()] });
    expect(read({ kind: 'studio', date: today() }).length).toBe(before);
  });
});
