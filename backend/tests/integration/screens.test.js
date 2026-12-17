'use strict';

const request = require('supertest');
const { buildTestApp, loginAs, uniqueName, teardown } = require('../support/testApp');

const { app } = buildTestApp();
let token;
let project;
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  token = await loginAs(app);
  project = (
    await request(app)
      .post('/api/projects')
      .set(auth())
      .send({ projectName: uniqueName('Screens Host'), status: 'Active' })
  ).body;
});
afterAll(teardown);

describe('Screens REST API', () => {
  let home;

  test('POST /api/projects/:projectId/screens creates a screen with numeric ScreenID linked to ProjectID', async () => {
    const res = await request(app)
      .post(`/api/projects/${project.projectId}/screens`)
      .set(auth())
      .send({ screenName: 'Home', description: 'Main dashboard', screenType: 'Screen', status: 'Active' });
    expect(res.status).toBe(201);
    expect(Number.isInteger(res.body.screenId)).toBe(true);
    expect(res.body).toMatchObject({
      projectId: project.projectId,
      projectName: project.projectName,
      screenName: 'Home',
      screenType: 'Screen',
      status: 'Active',
      hasDesign: false,
    });
    expect(res.headers.location).toBe(`/api/screens/${res.body.screenId}`);
    home = res.body;
  });

  test('defaults: screenType Screen, status Draft', async () => {
    const res = await request(app).post(`/api/projects/${project.projectId}/screens`).set(auth()).send({ screenName: 'Settings' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ screenType: 'Screen', status: 'Draft' });
    expect(res.body.screenId).toBeGreaterThan(home.screenId);
  });

  test('duplicate screen name within the same project returns 409', async () => {
    const res = await request(app).post(`/api/projects/${project.projectId}/screens`).set(auth()).send({ screenName: 'Home' });
    expect(res.status).toBe(409);
  });

  test('unsupported screen type is rejected (no unapproved types)', async () => {
    const res = await request(app).post(`/api/projects/${project.projectId}/screens`).set(auth()).send({ screenName: 'Popup', screenType: 'Modal' });
    expect(res.status).toBe(400);
  });

  test('creating a screen in an unknown project returns 404', async () => {
    const res = await request(app).post('/api/projects/99999999/screens').set(auth()).send({ screenName: 'Orphan' });
    expect(res.status).toBe(404);
  });

  test('project screen list and global screen list with project filter', async () => {
    const list = await request(app).get(`/api/projects/${project.projectId}/screens`).set(auth());
    expect(list.status).toBe(200);
    expect(list.body.items.map((s) => s.screenName)).toEqual(['Home', 'Settings']);
    expect(list.body.pagination.totalCount).toBe(2);

    const all = await request(app).get('/api/screens').query({ projectId: project.projectId, search: 'Sett' }).set(auth());
    expect(all.body.items).toHaveLength(1);
    expect(all.body.items[0].screenName).toBe('Settings');
  });

  test('project screenCount reflects screens', async () => {
    const res = await request(app).get(`/api/projects/${project.projectId}`).set(auth());
    expect(res.body.screenCount).toBe(2);
  });

  test('PUT /api/screens/:id updates; stale rowVersion returns 409', async () => {
    const res = await request(app)
      .put(`/api/screens/${home.screenId}`)
      .set(auth())
      .send({ screenName: 'Home', description: 'Landing dashboard', screenType: 'Screen', status: 'Active', rowVersion: home.rowVersion });
    expect(res.status).toBe(200);
    expect(res.body.description).toBe('Landing dashboard');

    const stale = await request(app)
      .put(`/api/screens/${home.screenId}`)
      .set(auth())
      .send({ screenName: 'Home', screenType: 'Screen', status: 'Active', rowVersion: home.rowVersion });
    expect(stale.status).toBe(409);
  });

  test('screen audit entries are recorded under the project', async () => {
    const res = await request(app).get(`/api/projects/${project.projectId}/audit-logs`).query({ module: 'Screens' }).set(auth());
    expect(res.status).toBe(200);
    expect(res.body.items.map((a) => a.action)).toEqual(expect.arrayContaining(['Create', 'Update']));
  });

  test('DELETE /api/screens/:id soft-deletes', async () => {
    expect((await request(app).delete(`/api/screens/${home.screenId}`).set(auth())).status).toBe(204);
    expect((await request(app).get(`/api/screens/${home.screenId}`).set(auth())).status).toBe(404);
  });

  test('deleting the project hides its screens', async () => {
    const other = (await request(app).post(`/api/projects/${project.projectId}/screens`).set(auth()).send({ screenName: 'Temp' })).body;
    await request(app).delete(`/api/projects/${project.projectId}`).set(auth());
    expect((await request(app).get(`/api/screens/${other.screenId}`).set(auth())).status).toBe(404);
    expect((await request(app).get(`/api/projects/${project.projectId}/screens`).set(auth())).status).toBe(404);
  });

  test('global audit log endpoint filters by module and paginates', async () => {
    const res = await request(app).get('/api/audit-logs').query({ module: 'Projects', pageSize: 2 }).set(auth());
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeLessThanOrEqual(2);
    expect(res.body.items.every((a) => a.module === 'Projects')).toBe(true);
  });
});
