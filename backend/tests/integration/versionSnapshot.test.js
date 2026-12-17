'use strict';

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { buildTestApp, loginAs, uniqueName, teardown, USE_REAL_DB } = require('../support/testApp');

const { app, fake } = buildTestApp();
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
const binary = (res, cb) => {
  const c = [];
  res.on('data', (d) => c.push(d));
  res.on('end', () => cb(null, Buffer.concat(c)));
};

let token;
let project;
let list;
let detail;
let v020;
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  token = await loginAs(app);
  project = (
    await request(app)
      .post('/api/projects')
      .set(auth())
      .send({ projectName: uniqueName('Snapshot'), status: 'Active' })
  ).body;
  list = (await request(app).post(`/api/projects/${project.projectId}/screens`).set(auth()).send({ screenName: 'Work Orders', status: 'Active' })).body;
  detail = (await request(app).post(`/api/projects/${project.projectId}/screens`).set(auth()).send({ screenName: 'Order Details', status: 'Active' })).body;
  await request(app)
    .put(`/api/projects/${project.projectId}/settings`)
    .set(auth())
    .send({ expoSlug: 'snapshot-app', androidPackage: 'com.mobilecode.snapshot', apiBaseUrlDev: 'http://10.0.0.5:4100' })
    .expect(200);
  await request(app)
    .put(`/api/screens/${list.screenId}/design`)
    .set(auth())
    .send({ design: sample('work-orders.design.json') })
    .expect(200);
  await request(app)
    .put(`/api/screens/${detail.screenId}/design`)
    .set(auth())
    .send({ design: sample('order-details.design.json') })
    .expect(200);
});
afterAll(teardown);

describe('Project version snapshot (FR-SCR-004)', () => {
  test("creating a version records every screen's current design version and the settings", async () => {
    const res = await request(app).post(`/api/projects/${project.projectId}/versions`).set(auth()).send({ bumpType: 'Minor', releaseNotes: 'J1 snapshot' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ versionNumber: '0.2.0', hasSnapshot: true, snapshotScreenCount: 2, snapshotDesignCount: 2 });
    v020 = res.body;

    const snap = (await request(app).get(`/api/projects/${project.projectId}/versions/${v020.projectVersionId}`).set(auth())).body;
    expect(snap.settings).toMatchObject({ expoSlug: 'snapshot-app', androidPackage: 'com.mobilecode.snapshot' });
    expect(snap.screens).toEqual([
      { screenId: list.screenId, screenName: 'Work Orders', status: 'Active', designVersionNo: 1 },
      { screenId: detail.screenId, screenName: 'Order Details', status: 'Active', designVersionNo: 1 },
    ]);
  });

  test('version list shows snapshot counts; the initial version has an empty snapshot', async () => {
    const items = (await request(app).get(`/api/projects/${project.projectId}/versions`).set(auth())).body.items;
    expect(items.map((v) => [v.versionNumber, v.snapshotScreenCount, v.snapshotDesignCount])).toEqual([
      ['0.2.0', 2, 2],
      ['0.1.0', 0, 0],
    ]);
  });

  test('exporting a version is reproducible after designs and settings change', async () => {
    const before = await request(app)
      .post(`/api/projects/${project.projectId}/exports`)
      .query({ projectVersionId: v020.projectVersionId })
      .set(auth())
      .buffer(true)
      .parse(binary);
    expect(before.status).toBe(201);
    expect(before.headers['content-disposition']).toContain('snapshot-app-v0.2.0-gen');

    // change the live design and the settings
    const changed = sample('work-orders.design.json');
    changed.screen.title = 'Changed Title';
    await request(app).put(`/api/screens/${list.screenId}/design`).set(auth()).send({ design: changed }).expect(200);
    await request(app)
      .put(`/api/projects/${project.projectId}/settings`)
      .set(auth())
      .send({ expoSlug: 'renamed-app', androidPackage: 'com.mobilecode.renamed' })
      .expect(200);

    const after = await request(app)
      .post(`/api/projects/${project.projectId}/exports`)
      .query({ projectVersionId: v020.projectVersionId })
      .set(auth())
      .buffer(true)
      .parse(binary);
    expect(after.headers['x-content-checksum']).toBe(before.headers['x-content-checksum']);
    expect(Buffer.compare(after.body, before.body)).toBe(0);

    // the current (unversioned) export reflects the changes
    const current = await request(app).post(`/api/projects/${project.projectId}/exports/check`).set(auth());
    expect(current.body.checksum).not.toBe(before.headers['x-content-checksum']);
    expect(current.body.fileName).toContain('renamed-app-v0.2.0');
    expect(current.body.screens.find((s) => s.routeName === 'work-orders').designVersionNo).toBe(2);
  });

  test('check by version reports fromSnapshot and the recorded design versions', async () => {
    const res = await request(app).post(`/api/projects/${project.projectId}/exports/check`).query({ projectVersionId: v020.projectVersionId }).set(auth());
    expect(res.body).toMatchObject({ canExport: true, fromSnapshot: true, projectVersion: '0.2.0' });
    expect(res.body.screens.map((s) => s.designVersionNo)).toEqual([1, 1]);
  });

  test('exporting the empty initial version explains why it cannot be generated', async () => {
    const items = (await request(app).get(`/api/projects/${project.projectId}/versions`).set(auth())).body.items;
    const initial = items.find((v) => v.versionNumber === '0.1.0');
    const res = await request(app).post(`/api/projects/${project.projectId}/exports/check`).query({ projectVersionId: initial.projectVersionId }).set(auth());
    expect(res.body.canExport).toBe(false);
    expect(res.body.errors[0].message).toMatch(/No screen with a saved design/);
  });

  (USE_REAL_DB ? test.skip : test)('versions created before snapshots existed return 409 with guidance', async () => {
    const items = (await request(app).get(`/api/projects/${project.projectId}/versions`).set(auth())).body.items;
    const initial = items.find((v) => v.versionNumber === '0.1.0');
    fake.state.versions.find((v) => v.ProjectVersionID === initial.projectVersionId).SettingsJson = null;
    const res = await request(app).post(`/api/projects/${project.projectId}/exports`).query({ projectVersionId: initial.projectVersionId }).set(auth());
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/before design snapshots existed/);
  });

  test('unknown version is 404; version of another project is 404', async () => {
    expect((await request(app).get(`/api/projects/${project.projectId}/versions/99999999`).set(auth())).status).toBe(404);
    const other = (
      await request(app)
        .post('/api/projects')
        .set(auth())
        .send({ projectName: uniqueName('Other') })
    ).body;
    expect(
      (await request(app).post(`/api/projects/${other.projectId}/exports/check`).query({ projectVersionId: v020.projectVersionId }).set(auth())).status,
    ).toBe(404);
  });
});
