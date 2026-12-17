'use strict';

/**
 * J2 data path through the API (Phase 3): gateway data sources are checked against the registry on save
 * (Design JSON spec §7.5) and at export, and the exported app calls the gateway with its public URL.
 */
process.env.GATEWAY_PUBLIC_URL_DEV = 'http://192.168.1.10:4000';

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const JSZip = require('jszip');
const { buildTestApp, loginAs, uniqueName, teardown } = require('../support/testApp');

const { app } = buildTestApp();
const SAMPLES = path.resolve(__dirname, '../../../samples/designs');
const sample = (f) => JSON.parse(fs.readFileSync(path.join(SAMPLES, f), 'utf8'));
const binary = (res, cb) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

let adminToken;
let devToken;
let project;
let listScreen;
let detailScreen;
const dev = () => ({ Authorization: `Bearer ${devToken}` });
const admin = () => ({ Authorization: `Bearer ${adminToken}` });
const operations = {};
const register = async (operationKey, procedureName, allowedRoles) => {
  const res = await request(app).post('/api/gateway/operations').set(admin()).send({
    operationKey,
    procedureName,
    environment: 'Development',
    accessType: 'Read',
    riskLevel: 'Low',
    allowedRoles,
    timeoutSeconds: 30,
  });
  operations[operationKey] = res.body;
  return res;
};
const listDesign = () => {
  const d = sample('work-orders-db.design.json');
  d.screen.isInitial = true;
  return d;
};

beforeAll(async () => {
  adminToken = await loginAs(app, 'admin', 'Admin@123');
  devToken = await loginAs(app);
  project = (
    await request(app)
      .post('/api/projects')
      .set(dev())
      .send({ projectName: uniqueName('J2'), status: 'Active' })
  ).body;
  listScreen = (await request(app).post(`/api/projects/${project.projectId}/screens`).set(dev()).send({ screenName: 'Orders SQL', status: 'Active' })).body;
  detailScreen = (await request(app).post(`/api/projects/${project.projectId}/screens`).set(dev()).send({ screenName: 'Order SQL', status: 'Active' })).body;
  await request(app).put(`/api/projects/${project.projectId}/settings`).set(dev()).send({
    appDisplayName: 'J2 App',
    expoSlug: 'j2-app',
    androidPackage: 'com.mobilecode.jtwo',
    apiBaseUrlDev: null,
    apiBaseUrlTest: null,
    themePrimaryColor: '#1a5fd0',
  });
});
afterAll(teardown);

describe('Gateway bindings in designs', () => {
  test('saving a design whose gateway operation is not registered is rejected with a pointer (spec §7.5)', async () => {
    const res = await request(app).put(`/api/screens/${listScreen.screenId}/design`).set(dev()).send({ design: listDesign() });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ field: '/dataSources/0/operationId', message: expect.stringMatching(/"workorders.list" is not registered/) }]);
  });

  test('after an Administrator registers the operations, the designs save', async () => {
    expect((await register('workorders.list', 'dbo.MobileCodeSample_WorkOrder_Listsp', ['Developer', 'Administrator', 'Anonymous'])).status).toBe(201);
    expect((await register('workorders.get', 'dbo.MobileCodeSample_WorkOrder_GetByIdsp', ['Developer', 'Administrator'])).status).toBe(201);
    expect((await request(app).put(`/api/screens/${listScreen.screenId}/design`).set(dev()).send({ design: listDesign() })).status).toBe(200);
    expect(
      (
        await request(app)
          .put(`/api/screens/${detailScreen.screenId}/design`)
          .set(dev())
          .send({ design: sample('order-details-db.design.json') })
      ).status,
    ).toBe(200);
  });

  test('inputs and outputs are checked against the stored parameters and result-set fields', async () => {
    const discovered = await request(app)
      .post(`/api/gateway/operations/${operations['workorders.list'].operationId}/schema-discoveries`)
      .set(admin())
      .send({ parameters: {} });
    await request(app)
      .put(`/api/gateway/operations/${operations['workorders.list'].operationId}/schema`)
      .set(admin())
      .send({ resultSets: discovered.body.resultSets, source: 'Discovered' });
    const d = listDesign();
    d.dataSources[0].inputs[0].param = 'Customer';
    d.dataSources[0].outputs[1].jsonColumn = 'GeneratedUtc';
    const res = await request(app).post(`/api/screens/${listScreen.screenId}/design/validation`).set(dev()).send({ design: d });
    expect(res.body.valid).toBe(false);
    expect(res.body.errors.map((e) => e.field)).toEqual(['/dataSources/0/inputs/0/param', '/dataSources/0/outputs/1/jsonColumn']);
  });
});

describe('Export with gateway data sources', () => {
  test('the export check requires the Anonymous role for operations the app calls', async () => {
    const check = (await request(app).post(`/api/projects/${project.projectId}/exports/check`).set(dev())).body;
    expect(check.canExport).toBe(false);
    expect(check.errors.map((e) => e.message).join('\n')).toMatch(/Allow the Anonymous role on "workorders.get"/);
  });

  test('once allowed, the ZIP calls the gateway by operation identifier with the public gateway URL', async () => {
    const op = operations['workorders.get'];
    const upd = await request(app)
      .put(`/api/gateway/operations/${op.operationId}`)
      .set(admin())
      .send({
        operationKey: op.operationKey,
        procedureName: op.procedureName,
        environment: 'Development',
        accessType: 'Read',
        riskLevel: 'Low',
        allowedRoles: ['Developer', 'Administrator', 'Anonymous'],
        timeoutSeconds: 30,
        rowVersion: op.rowVersion,
      });
    expect(upd.status).toBe(200);
    const check = (await request(app).post(`/api/projects/${project.projectId}/exports/check`).set(dev())).body;
    expect(check.canExport).toBe(true);
    expect(check.warnings.join('\n')).toMatch(/not registered for Testing/);

    const res = await request(app).post(`/api/projects/${project.projectId}/exports`).set(dev()).buffer(true).parse(binary);
    expect(res.status).toBe(201);
    const zip = await JSZip.loadAsync(res.body);
    const root = Object.keys(zip.files)[0].split('/')[0];
    const appJson = JSON.parse(await zip.file(`${root}/app.json`).async('string'));
    expect(appJson.expo.extra.gatewayBaseUrls).toEqual({ development: 'http://192.168.1.10:4000', testing: null });
    const ds = await zip.file(`${root}/screens/work-orders-db.logic.js`).async('string');
    expect(ds).toMatch(/gatewayRequest\("workorders\.list"/);
    const everything = (
      await Promise.all(
        Object.values(zip.files)
          .filter((f) => !f.dir)
          .map((f) => f.async('string')),
      )
    ).join('\n');
    expect(everything).not.toMatch(/MobileCodeSample_WorkOrder_Listsp|GATEWAY_DEV_DB|password=/i);
  });
});
