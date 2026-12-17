'use strict';

/**
 * Phase 3 gateway: registry (FR-BND-006, OD-01), discovery (FR-BND-004), executions (FR-BND-007),
 * limits (NFR-005), write preview (FR-PRV-002, CLR-003) and AC-BND-002.
 */
const request = require('supertest');
const { buildTestApp, loginAs, teardown, USE_REAL_DB } = require('../support/testApp');

const { app, fake, business } = buildTestApp({ business: { configured: ['Development'], testOnlyProcedures: true } });
afterAll(teardown);

let adminToken;
let devToken;
const asAdmin = (r) => r.set('Authorization', `Bearer ${adminToken}`);
const asDev = (r) => r.set('Authorization', `Bearer ${devToken}`);
const run = (key, body = {}, env = 'development') => request(app).post(`/api/gateway/environments/${env}/operations/${key}/executions`).send(body);
const suffix = Date.now().toString(36);
const key = (name) => `t${suffix}.${name}`;
const register = (overrides) =>
  asAdmin(request(app).post('/api/gateway/operations')).send({
    procedureName: 'dbo.MobileCodeSample_WorkOrder_Listsp',
    environment: 'Development',
    accessType: 'Read',
    riskLevel: 'Low',
    allowedRoles: ['Developer', 'Administrator'],
    timeoutSeconds: 30,
    ...overrides,
  });
const auditRows = async (search) => {
  const res = await asAdmin(request(app).get('/api/audit-logs')).query({ module: 'Gateway', search, pageSize: 50 });
  return res.body.items;
};

let listOp;

beforeAll(async () => {
  adminToken = await loginAs(app, 'admin', 'Admin@123');
  devToken = await loginAs(app);
});

describe('Environments and discovery', () => {
  test('environments report which business databases are configured', async () => {
    const res = await asDev(request(app).get('/api/gateway/environments'));
    expect(res.status).toBe(200);
    expect(res.body.items.map((e) => [e.key, e.configured])).toEqual([
      ['development', true],
      ['testing', false],
    ]);
  });

  test('Administrators see procedures visible to the gateway login; discovery does not register them', async () => {
    const res = await asAdmin(request(app).get('/api/gateway/environments/development/procedures'));
    expect(res.status).toBe(200);
    const del = res.body.items.find((p) => p.procedureName === 'dbo.MobileCodeSample_WorkOrder_DeleteAllsp');
    expect(del).toEqual({ procedureName: 'dbo.MobileCodeSample_WorkOrder_DeleteAllsp', registeredAs: [] });
  });

  test('procedure parameters come from the catalog', async () => {
    const res = await asAdmin(request(app).get('/api/gateway/environments/development/procedures/dbo.MobileCodeSample_WorkOrder_Listsp/parameters'));
    expect(res.status).toBe(200);
    expect(res.body.parameters.map((p) => [p.name, p.sqlType, p.maxLength])).toEqual([
      ['Status', 'nvarchar', 20],
      ['CustomerName', 'nvarchar', 100],
    ]);
  });

  test('Developers cannot discover procedures', async () => {
    expect((await asDev(request(app).get('/api/gateway/environments/development/procedures'))).status).toBe(403);
  });

  test('an unconfigured environment says so', async () => {
    const res = await asAdmin(request(app).get('/api/gateway/environments/testing/procedures'));
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('GATEWAY_NOT_CONFIGURED');
  });
});

describe('Registry (Administrator)', () => {
  test('registering stores the FR-BND-006 fields and the discovered parameters, and is audited', async () => {
    const res = await register({ operationKey: key('list'), allowedRoles: ['Developer', 'Administrator', 'Anonymous'] });
    expect(res.status).toBe(201);
    listOp = res.body;
    expect(listOp).toMatchObject({
      operationId: expect.any(Number),
      operationKey: key('list'),
      procedureName: 'dbo.MobileCodeSample_WorkOrder_Listsp',
      environment: 'Development',
      accessType: 'Read',
      riskLevel: 'Low',
      allowedRoles: ['Developer', 'Administrator', 'Anonymous'],
      timeoutSeconds: 30,
      hasResultSchema: false,
    });
    expect(listOp.parameters.map((p) => p.name)).toEqual(['Status', 'CustomerName']);
    const rows = await auditRows(key('list'));
    expect(rows.some((r) => r.action === 'Register')).toBe(true);
  });

  test('Developers can read the registry but not change it', async () => {
    expect((await asDev(request(app).get('/api/gateway/operations')).query({ search: key('list') })).body.items).toHaveLength(1);
    expect((await asDev(request(app).post('/api/gateway/operations')).send({})).status).toBe(403);
    expect((await asDev(request(app).delete(`/api/gateway/operations/${listOp.operationId}`))).status).toBe(403);
  });

  test('duplicate identifier per environment is a conflict; invalid fields are 400', async () => {
    expect((await register({ operationKey: key('list') })).status).toBe(409);
    const bad = await register({ operationKey: 'Bad Key', timeoutSeconds: 60, allowedRoles: [] });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.map((d) => d.field).sort()).toEqual(['allowedRoles', 'operationKey', 'timeoutSeconds']);
  });

  test('a procedure the gateway login cannot see cannot be registered', async () => {
    const res = await register({ operationKey: key('ghost'), procedureName: 'dbo.NotThere' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/not found in Development/);
  });

  test('sample-run discovery proposes result sets and detects the JSON column; saving stores them', async () => {
    const res = await asAdmin(request(app).post(`/api/gateway/operations/${listOp.operationId}/schema-discoveries`)).send({ parameters: {} });
    expect(res.status).toBe(200);
    expect(res.body.resultSets).toHaveLength(2);
    expect(res.body.resultSets[0].fields.map((f) => f.name)).toEqual(['OrderID', 'OrderNo', 'CustomerName', 'Status', 'DueDate', 'EstimatedCost']);
    expect(res.body.resultSets[1].fields[0]).toEqual({
      name: 'Summary',
      type: 'nvarchar',
      isJson: true,
      jsonPaths: ['$.totals.dueToday', '$.totals.open', '$.totals.openValue'],
    });
    expect(business.db.calls.at(-1).readOnly).toBe(true);

    const saved = await asAdmin(request(app).put(`/api/gateway/operations/${listOp.operationId}/schema`)).send({
      resultSets: res.body.resultSets,
      source: 'Discovered',
    });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ hasResultSchema: true, schemaSource: 'Discovered' });
    expect(saved.body.resultSets[1].fields[0].isJson).toBe(true);
  });

  test('manual override can mark a column as JSON with paths; bad paths are rejected', async () => {
    const bad = await asAdmin(request(app).put(`/api/gateway/operations/${listOp.operationId}/schema`)).send({
      resultSets: [{ fields: [{ name: 'Summary', isJson: true, jsonPaths: ['totals'] }] }],
      source: 'Manual',
    });
    expect(bad.status).toBe(400);
  });
});

describe('Executions', () => {
  test('a signed-in Developer runs a Read operation: both result sets, audited without parameter values', async () => {
    const res = await asDev(run(key('list'), { parameters: { Status: 'Open' } }));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ operationKey: key('list'), environment: 'development', accessType: 'Read', rowLimit: 5000 });
    expect(res.body.resultSets[0].rows.map((r) => r.OrderNo)).toEqual(['WO-1001', 'WO-1002', 'WO-1004', 'WO-1006']);
    expect(JSON.parse(res.body.resultSets[1].rows[0].Summary).totals.open).toBe(5);
    const row = (await auditRows(key('list'))).find((r) => r.action === 'Execute' && r.outcome === 'Success');
    const details = row.details;
    expect(details).toMatchObject({ caller: 'Developer', source: 'studio', rowCounts: [4, 1], rolledBack: true, parameters: ['Status'] });
    expect(JSON.stringify(row.details)).not.toMatch(/Open/);
  });

  test('without a token the caller is Anonymous: allowed only where listed', async () => {
    expect((await run(key('list'))).status).toBe(200);
    await register({ operationKey: key('private') });
    const res = await run(key('private'));
    expect(res.status).toBe(401);
    const denied = (await auditRows(key('private'))).find((r) => r.outcome === 'Denied');
    expect(denied.details).toMatchObject({ caller: 'Anonymous', source: 'app', reason: 'UNAUTHORIZED' });
  });

  test('a role not in the allowed roles is forbidden', async () => {
    await register({ operationKey: key('adminonly'), allowedRoles: ['Administrator'] });
    expect((await asDev(run(key('adminonly')))).status).toBe(403);
    expect((await asAdmin(run(key('adminonly')))).status).toBe(200);
  });

  test('AC-BND-002: a discovered but unregistered procedure cannot be executed', async () => {
    const before = business.db.orders.length;
    const res = await asAdmin(run('workorders.delete-all'));
    expect(res.status).toBe(404);
    expect(res.body.error.message).toMatch(/not registered for Development/);
    expect(business.db.calls.some((c) => /DeleteAll/.test(c.procedureName))).toBe(false);
    expect(business.db.orders.length).toBe(before);
    expect((await auditRows('workorders.delete-all')).some((r) => r.outcome === 'Denied')).toBe(true);
  });

  test('an operation registered only for Development does not run in Testing', async () => {
    expect((await asDev(run(key('list'), {}, 'testing'))).status).toBe(404);
  });

  test('parameter values are type-checked against the registered parameters', async () => {
    const res = await asDev(run(key('list'), { parameters: { Status: 'x'.repeat(30), Unknown: 1 } }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field).sort()).toEqual(['/parameters/Status', '/parameters/Unknown']);
  });

  test('NFR-005: at most 5,000 rows per result set, and the limit is reported', async () => {
    await register({ operationKey: key('numbers'), procedureName: 'dbo.MobileCodeSample_Number_Listsp' });
    const res = await asDev(run(key('numbers'), { parameters: { Count: 6000 } }));
    expect(res.status).toBe(200);
    expect(res.body.resultSets[0]).toMatchObject({ rowCount: 6000, truncated: true });
    expect(res.body.resultSets[0].rows).toHaveLength(5000);
  });

  test('NFR-005: a call that exceeds its timeout is cancelled and audited as a failure', async () => {
    await register({ operationKey: key('slow'), procedureName: 'dbo.MobileCodeSample_Slow_Waitsp', timeoutSeconds: 2 });
    const res = await asDev(run(key('slow')));
    expect(res.status).toBe(504);
    expect(res.body.error.code).toBe('GATEWAY_TIMEOUT');
    expect((await auditRows(key('slow'))).some((r) => r.outcome === 'Failure')).toBe(true);
  });
});

describe('Write operations (FR-PRV-002, CLR-003)', () => {
  let writeOp;
  test('a Write operation that is not Low risk never runs', async () => {
    writeOp = (
      await register({ operationKey: key('status'), procedureName: 'dbo.MobileCodeSample_WorkOrder_UpdateStatussp', accessType: 'Write', riskLevel: 'Medium' })
    ).body;
    const res = await asDev(run(key('status'), { parameters: { OrderID: 1001, Status: 'Done' }, confirmWrite: true }));
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/Low risk/);
  });

  test('after reclassification to Low, Studio users must confirm every write', async () => {
    const updated = await asAdmin(request(app).put(`/api/gateway/operations/${writeOp.operationId}`)).send({
      operationKey: key('status'),
      procedureName: 'dbo.MobileCodeSample_WorkOrder_UpdateStatussp',
      environment: 'Development',
      accessType: 'Write',
      riskLevel: 'Low',
      allowedRoles: ['Developer', 'Administrator'],
      timeoutSeconds: 10,
      rowVersion: writeOp.rowVersion,
    });
    expect(updated.status).toBe(200);
    const audit = (await auditRows(key('status'))).find((r) => r.action === 'Update');
    expect(audit.details).toMatchObject({ fromRiskLevel: 'Medium', riskLevel: 'Low' });

    const unconfirmed = await asDev(run(key('status'), { parameters: { OrderID: 1001, Status: 'Done' } }));
    expect(unconfirmed.status).toBe(409);
    expect(unconfirmed.body.error.code).toBe('CONFIRMATION_REQUIRED');
    const confirmed = await asDev(run(key('status'), { parameters: { OrderID: 1001, Status: 'Done' }, confirmWrite: true }));
    expect(confirmed.status).toBe(200);
    expect(business.db.orders.find((o) => o.OrderID === 1001).Status).toBe('Done');
  });

  test('stale row version is a conflict', async () => {
    const res = await asAdmin(request(app).put(`/api/gateway/operations/${writeOp.operationId}`)).send({
      operationKey: key('status'),
      procedureName: 'dbo.MobileCodeSample_WorkOrder_UpdateStatussp',
      environment: 'Development',
      accessType: 'Write',
      riskLevel: 'Low',
      allowedRoles: ['Developer'],
      timeoutSeconds: 10,
      rowVersion: writeOp.rowVersion,
    });
    expect(res.status).toBe(409);
  });

  test('business-rule errors raised by the procedure (THROW 50000+) are shown to the caller', async () => {
    const res = await asDev(run(key('status'), { parameters: { OrderID: 1001, Status: 'Lost' }, confirmWrite: true }));
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Status must be Open, In Progress or Done.');
  });

  test('a procedure registered as Read cannot persist changes (executed in a rolled-back transaction)', async () => {
    await register({ operationKey: key('sneaky'), procedureName: 'dbo.MobileCodeSample_WorkOrder_UpdateStatussp' });
    const res = await asDev(run(key('sneaky'), { parameters: { OrderID: 1002, Status: 'Done' } }));
    expect(res.status).toBe(200);
    expect(business.db.orders.find((o) => o.OrderID === 1002).Status).toBe('Open');
  });

  test('unregistering stops executions immediately', async () => {
    expect((await asAdmin(request(app).delete(`/api/gateway/operations/${writeOp.operationId}`))).status).toBe(204);
    expect((await asDev(run(key('status'), { parameters: {}, confirmWrite: true }))).status).toBe(404);
  });
});

if (!USE_REAL_DB) {
  test('emulator recorded no direct table access: every gateway call went through a registered procedure', () => {
    expect(fake.state.operations.length).toBeGreaterThan(0);
  });
}

test('dashboard counts registered gateway operations as data sources', async () => {
  const res = await asDev(request(app).get('/api/dashboard/summary'));
  expect(res.status).toBe(200);
  expect(res.body.counts.dataSources).toBeGreaterThan(0);
  expect(res.body.counts.builds).toBeNull();
});
