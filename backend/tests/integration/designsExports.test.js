'use strict';

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const JSZip = require('jszip');
const { GENERATOR_VERSION } = require('rnlcs-generator');
const ZIP_ROOT = `field-service-qa-v0.1.0-gen${GENERATOR_VERSION}`;
const { buildTestApp, loginAs, uniqueName, teardown } = require('../support/testApp');

const { app } = buildTestApp();
const SAMPLES = path.resolve(__dirname, '../../../samples/designs');
const sample = (f) => {
  const d = JSON.parse(fs.readFileSync(path.join(SAMPLES, f), 'utf8'));
  // These projects hold only the J1 screens: drop the buttons that open the Phase 4 screens.
  if (f === 'work-orders.design.json') {
    d.components = d.components.filter((c) => c.id !== 'cmp_wonav001');
    d.workflows = d.workflows.filter((w) => !['wf_new00001', 'wf_parts001'].includes(w.id));
  }
  return d;
};

let token;
let project;
let listScreen;
let detailScreen;
const auth = () => ({ Authorization: `Bearer ${token}` });

/** supertest binary parser for ZIP downloads */
const binary = (res, cb) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

beforeAll(async () => {
  token = await loginAs(app);
  project = (
    await request(app)
      .post('/api/projects')
      .set(auth())
      .send({ projectName: uniqueName('Skeleton'), status: 'Active' })
  ).body;
  listScreen = (await request(app).post(`/api/projects/${project.projectId}/screens`).set(auth()).send({ screenName: 'Work Orders', status: 'Active' })).body;
  detailScreen = (await request(app).post(`/api/projects/${project.projectId}/screens`).set(auth()).send({ screenName: 'Order Details', status: 'Active' }))
    .body;
});
afterAll(teardown);

describe('Screen designs (FR-DJ, FR-SCR-003)', () => {
  test('a new screen has no design yet (version 0)', async () => {
    const res = await request(app).get(`/api/screens/${listScreen.screenId}/design`).set(auth());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ screenId: listScreen.screenId, projectId: project.projectId, versionNo: 0, design: null });
  });

  test('invalid design is rejected with JSON-pointer details and nothing is saved', async () => {
    const d = sample('work-orders.design.json');
    d.components[1].id = 'not-an-id';
    const res = await request(app).put(`/api/screens/${listScreen.screenId}/design`).set(auth()).send({ design: d });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ field: '/components/1/id' })]));
    expect((await request(app).get(`/api/screens/${listScreen.screenId}/design/versions`).set(auth())).body.items).toHaveLength(0);
  });

  test('validation endpoint reports errors without saving', async () => {
    const d = sample('work-orders.design.json');
    const ok = await request(app).post(`/api/screens/${listScreen.screenId}/design/validation`).set(auth()).send({ design: d });
    expect(ok.body).toEqual({ valid: true, errors: [] });
    d.screen.routeName = 'Work Orders';
    const bad = await request(app).post(`/api/screens/${listScreen.screenId}/design/validation`).set(auth()).send({ design: d });
    expect(bad.body.valid).toBe(false);
    expect(bad.body.errors[0].field).toBe('/screen/routeName');
    expect((await request(app).get(`/api/screens/${listScreen.screenId}/design`).set(auth())).body.versionNo).toBe(0);
  });

  test('missing or non-object design body is a 400', async () => {
    expect((await request(app).put(`/api/screens/${listScreen.screenId}/design`).set(auth()).send({})).status).toBe(400);
    expect(
      (
        await request(app)
          .put(`/api/screens/${listScreen.screenId}/design`)
          .set(auth())
          .send({ design: [1, 2] })
      ).status,
    ).toBe(400);
  });

  test('AC-DJ-002: save then reopen is lossless; version 1 created; screenId normalized', async () => {
    const d = sample('work-orders.design.json');
    const saved = await request(app)
      .put(`/api/screens/${listScreen.screenId}/design`)
      .set(auth())
      .send({ design: d, comment: 'First cut', expectedVersionNo: 0 });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ versionNo: 1, isCurrent: true, schemaVersion: '1.0', comment: 'First cut' });

    const reopened = (await request(app).get(`/api/screens/${listScreen.screenId}/design`).set(auth())).body;
    expect(reopened.versionNo).toBe(1);
    expect(reopened.design).toEqual({ ...d, screen: { ...d.screen, screenId: listScreen.screenId } });
  });

  test('stale expectedVersionNo returns 409; correct one creates version 2; history is immutable', async () => {
    const d = sample('work-orders.design.json');
    d.screen.title = 'Open Work Orders';
    const stale = await request(app).put(`/api/screens/${listScreen.screenId}/design`).set(auth()).send({ design: d, expectedVersionNo: 0 });
    expect(stale.status).toBe(409);
    const ok = await request(app).put(`/api/screens/${listScreen.screenId}/design`).set(auth()).send({ design: d, expectedVersionNo: 1 });
    expect(ok.body.versionNo).toBe(2);

    const list = (await request(app).get(`/api/screens/${listScreen.screenId}/design/versions`).set(auth())).body.items;
    expect(list.map((v) => [v.versionNo, v.isCurrent])).toEqual([
      [2, true],
      [1, false],
    ]);
    const v1 = (await request(app).get(`/api/screens/${listScreen.screenId}/design/versions/1`).set(auth())).body;
    expect(v1.design.screen.title).toBe('Work Orders');
    expect((await request(app).get(`/api/screens/${listScreen.screenId}/design/versions/99`).set(auth())).status).toBe(404);
  });

  test('project-level rule: routeName must be unique across screens', async () => {
    const clash = sample('order-details.design.json');
    clash.screen.routeName = 'work-orders';
    const res = await request(app).put(`/api/screens/${detailScreen.screenId}/design`).set(auth()).send({ design: clash });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].message).toMatch(/already used/);
  });

  test('design saves are audited under the Designs module', async () => {
    const res = await request(app).get(`/api/projects/${project.projectId}/audit-logs`).query({ module: 'Designs' }).set(auth());
    expect(res.body.items.length).toBeGreaterThanOrEqual(2);
    expect(res.body.items[0]).toMatchObject({ action: 'Save', entityType: 'Screen' });
  });
});

describe('App settings (FR-SET-003)', () => {
  test('validation rejects bad package, slug, URL with credentials and colour', async () => {
    const res = await request(app).put(`/api/projects/${project.projectId}/settings`).set(auth()).send({
      expoSlug: 'Field Service',
      androidPackage: 'fieldservice',
      apiBaseUrlDev: 'http://user:pw@10.0.0.5:4100',
      themePrimaryColor: 'blue',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['expoSlug', 'androidPackage', 'apiBaseUrlDev', 'themePrimaryColor']));
  });

  test('valid settings are saved, returned on GET project, and audited', async () => {
    const body = {
      appDisplayName: 'Field Service',
      expoSlug: 'field-service-qa',
      androidPackage: 'com.mobilecode.fieldserviceqa',
      apiBaseUrlDev: 'http://192.168.1.20:4100',
      apiBaseUrlTest: 'https://test-api.example.com',
      themePrimaryColor: '#0b5394',
    };
    const res = await request(app).put(`/api/projects/${project.projectId}/settings`).set(auth()).send(body);
    expect(res.status).toBe(200);
    expect(res.body.settings).toEqual(body);
    expect((await request(app).get(`/api/projects/${project.projectId}`).set(auth())).body.settings).toEqual(body);
  });
});

describe('Export (FR-GEN)', () => {
  test('check reports blocking errors before all screens are ready', async () => {
    // Only the list screen has a design; it navigates to "order-details", which does not exist yet.
    const res = await request(app).post(`/api/projects/${project.projectId}/exports/check`).set(auth());
    expect(res.status).toBe(200);
    expect(res.body.canExport).toBe(false);
    expect(res.body.errors.map((e) => e.message).join(' ')).toMatch(/order-details/);
    const exp = await request(app).post(`/api/projects/${project.projectId}/exports`).set(auth());
    expect(exp.status).toBe(400);
    expect(exp.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('after both designs are saved, export returns a ZIP with manifest; same input -> same checksum', async () => {
    await request(app)
      .put(`/api/screens/${detailScreen.screenId}/design`)
      .set(auth())
      .send({ design: sample('order-details.design.json') })
      .expect(200);

    const check = (await request(app).post(`/api/projects/${project.projectId}/exports/check`).set(auth())).body;
    expect(check).toMatchObject({ canExport: true, errors: [] });

    const res = await request(app).post(`/api/projects/${project.projectId}/exports`).set(auth()).buffer(true).parse(binary);
    expect(res.status).toBe(201);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toContain(`${ZIP_ROOT}.zip`);
    expect(res.headers['x-content-checksum']).toBe(check.checksum);

    const zip = await JSZip.loadAsync(res.body);
    const manifest = JSON.parse(await zip.file(`${ZIP_ROOT}/mobilecode.manifest.json`).async('string'));
    expect(manifest.screens).toEqual([
      expect.objectContaining({ screenId: detailScreen.screenId, routeName: 'order-details', designVersionNo: 1 }),
      expect.objectContaining({ screenId: listScreen.screenId, routeName: 'work-orders', designVersionNo: 2, isInitial: true }),
    ]);
    const appJson = JSON.parse(await zip.file(`${ZIP_ROOT}/app.json`).async('string'));
    expect(appJson.expo.android.package).toBe('com.mobilecode.fieldserviceqa');

    const again = await request(app).post(`/api/projects/${project.projectId}/exports`).set(auth()).buffer(true).parse(binary);
    expect(again.headers['x-content-checksum']).toBe(res.headers['x-content-checksum']);
    expect(Buffer.compare(again.body, res.body)).toBe(0);
  });

  test('exports are audited (Generation module) with checksum and design versions', async () => {
    const res = await request(app).get(`/api/projects/${project.projectId}/audit-logs`).query({ module: 'Generation' }).set(auth());
    const outcomes = res.body.items.map((a) => a.outcome);
    expect(outcomes).toEqual(expect.arrayContaining(['Success', 'Failure']));
    const ok = res.body.items.find((a) => a.outcome === 'Success');
    expect(ok.details).toMatchObject({ generatorVersion: GENERATOR_VERSION, projectVersion: '0.1.0' });
    expect(ok.details.checksum).toMatch(/^[0-9a-f]{64}$/);
  });

  test('unknown project export is a 404', async () => {
    expect((await request(app).post('/api/projects/99999999/exports').set(auth())).status).toBe(404);
  });
});
