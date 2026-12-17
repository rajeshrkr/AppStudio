'use strict';

const request = require('supertest');
const { buildTestApp, loginAs, uniqueName, teardown } = require('../support/testApp');

const { app, fake } = buildTestApp();
let token;
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  token = await loginAs(app);
});
afterAll(teardown);

describe('Projects REST API (stored procedures only)', () => {
  let project;

  test('POST /api/projects creates a project with a numeric SQL identity ProjectID', async () => {
    const name = uniqueName('Field Service App');
    const res = await request(app)
      .post('/api/projects')
      .set(auth())
      .set('X-Correlation-ID', 'create-project-001')
      .send({ projectName: `  ${name}  `, description: 'Field service management application', status: 'Active' });
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/projects/${res.body.projectId}`);
    expect(Number.isInteger(res.body.projectId)).toBe(true);
    expect(res.body).toMatchObject({ projectName: name, status: 'Active', currentVersion: '0.1.0', screenCount: 0, createdBy: 'developer' });
    expect(res.body.rowVersion).toMatch(/^[A-Za-z0-9+/]{11}=$/);
    project = res.body;
  });

  test('a second project receives a larger, different numeric ID (not a GUID)', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set(auth())
      .send({ projectName: uniqueName('Inventory Mobile') });
    expect(res.status).toBe(201);
    expect(res.body.projectId).toBeGreaterThan(project.projectId);
    expect(res.body.status).toBe('Draft');
  });

  test('create writes an audit entry with user and correlation ID', async () => {
    const res = await request(app).get(`/api/projects/${project.projectId}/audit-logs`).set(auth());
    expect(res.status).toBe(200);
    const created = res.body.items.find((a) => a.action === 'Create' && a.module === 'Projects');
    expect(created).toMatchObject({ userName: 'developer', correlationId: 'create-project-001', entityId: String(project.projectId), outcome: 'Success' });
  });

  test('duplicate project name returns 409 CONFLICT', async () => {
    const res = await request(app).post('/api/projects').set(auth()).send({ projectName: project.projectName });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  test('validation: missing name and bad status return 400 with details', async () => {
    const res = await request(app).post('/api/projects').set(auth()).send({ projectName: '   ', status: 'Live' });
    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['projectName', 'status']));
  });

  test('validation: name over 150 characters is rejected', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set(auth())
      .send({ projectName: 'x'.repeat(151) });
    expect(res.status).toBe(400);
  });

  test('GET /api/projects lists with pagination and search', async () => {
    const res = await request(app).get('/api/projects').query({ search: project.projectName, page: 1, pageSize: 10 }).set(auth());
    expect(res.status).toBe(200);
    expect(res.body.items[0].projectId).toBe(project.projectId);
    expect(res.body.pagination).toMatchObject({ pageNumber: 1, pageSize: 10, totalCount: 1, totalPages: 1 });
  });

  test('GET /api/projects rejects invalid paging', async () => {
    const res = await request(app).get('/api/projects').query({ pageSize: 5000 }).set(auth());
    expect(res.status).toBe(400);
  });

  test('GET /api/projects/:id returns the project; unknown id returns 404; non-numeric id returns 400', async () => {
    expect((await request(app).get(`/api/projects/${project.projectId}`).set(auth())).body.projectName).toBe(project.projectName);
    const missing = await request(app).get('/api/projects/99999999').set(auth());
    expect(missing.status).toBe(404);
    expect(missing.body.error).toMatchObject({ code: 'NOT_FOUND', message: 'Project not found.' });
    expect((await request(app).get('/api/projects/abc').set(auth())).status).toBe(400);
  });

  test('PUT /api/projects/:id updates with optimistic concurrency', async () => {
    const res = await request(app)
      .put(`/api/projects/${project.projectId}`)
      .set(auth())
      .send({ projectName: project.projectName, description: 'Updated description', status: 'Active', rowVersion: project.rowVersion });
    expect(res.status).toBe(200);
    expect(res.body.description).toBe('Updated description');
    expect(res.body.rowVersion).not.toBe(project.rowVersion);

    const stale = await request(app)
      .put(`/api/projects/${project.projectId}`)
      .set(auth())
      .send({ projectName: project.projectName, description: 'Stale write', status: 'Active', rowVersion: project.rowVersion });
    expect(stale.status).toBe(409);
    expect(stale.body.error.message).toMatch(/changed by another user/);
    project = res.body;
  });

  test('versions: initial version exists and a Minor bump produces 0.2.0', async () => {
    const list = await request(app).get(`/api/projects/${project.projectId}/versions`).set(auth());
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ versionNumber: '0.1.0', isCurrent: true });

    const created = await request(app)
      .post(`/api/projects/${project.projectId}/versions`)
      .set(auth())
      .send({ bumpType: 'Minor', releaseNotes: 'Second iteration' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ versionNumber: '0.2.0', isCurrent: true });

    const major = await request(app).post(`/api/projects/${project.projectId}/versions`).set(auth()).send({ bumpType: 'Major' });
    expect(major.body.versionNumber).toBe('1.0.0');
    expect((await request(app).get(`/api/projects/${project.projectId}`).set(auth())).body.currentVersion).toBe('1.0.0');

    const bad = await request(app).post(`/api/projects/${project.projectId}/versions`).set(auth()).send({ bumpType: 'Huge' });
    expect(bad.status).toBe(400);
  });

  test('dashboard summary returns counts and recent projects', async () => {
    const res = await request(app).get('/api/dashboard/summary').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.counts.projects).toBeGreaterThanOrEqual(2);
    expect(res.body.recentProjects.length).toBeGreaterThan(0);
    expect(res.body.recentProjects.length).toBeLessThanOrEqual(5);
  });

  test('DELETE /api/projects/:id soft-deletes; project then returns 404', async () => {
    const del = await request(app).delete(`/api/projects/${project.projectId}`).set(auth());
    expect(del.status).toBe(204);
    expect((await request(app).get(`/api/projects/${project.projectId}`).set(auth())).status).toBe(404);
    expect((await request(app).delete(`/api/projects/${project.projectId}`).set(auth())).status).toBe(404);
  });

  test('a deleted project name can be reused (filtered unique index)', async () => {
    const res = await request(app).post('/api/projects').set(auth()).send({ projectName: project.projectName });
    expect(res.status).toBe(201);
    expect(res.body.projectId).not.toBe(project.projectId);
  });
});

describe('Error handling safety', () => {
  test('SQL failures return a clear message without internals for non-Admin users', async () => {
    if (!fake) return;
    const { setProcedureExecutor } = require('../../src/shared/db/procedureClient');
    setProcedureExecutor(async () => {
      const err = new Error("Invalid column name 'SecretColumn'. Login failed for user 'sa'.");
      err.number = 207;
      throw err;
    });
    try {
      const res = await request(app).get('/api/projects').set(auth()).set('X-Correlation-ID', 'boom-00000001');
      expect(res.status).toBe(500);
      expect(res.body.error).toEqual({ code: 'DATABASE_OUT_OF_DATE', message: 'The database is not up to date for this feature. Ask the administrator to run the latest database scripts.', correlationId: 'boom-00000001' });
      expect(JSON.stringify(res.body)).not.toMatch(/SecretColumn|sa'|stack/);
    } finally {
      setProcedureExecutor(fake);
    }
  });

  test('database connection failures return 503', async () => {
    if (!fake) return;
    const { setProcedureExecutor } = require('../../src/shared/db/procedureClient');
    setProcedureExecutor(async () => {
      const err = new Error('Failed to connect to localhost:1433');
      err.name = 'ConnectionError';
      err.code = 'ESOCKET';
      throw err;
    });
    try {
      const res = await request(app).get('/api/projects').set(auth());
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
      expect(res.body.error.message).not.toMatch(/1433/);
    } finally {
      setProcedureExecutor(fake);
    }
  });
});
