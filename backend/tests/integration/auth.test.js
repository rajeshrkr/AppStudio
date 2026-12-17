'use strict';

const request = require('supertest');
const { buildTestApp, teardown, USE_REAL_DB } = require('../support/testApp');

const { app, fake } = buildTestApp();
afterAll(teardown);

describe('Health and authentication', () => {
  test('GET /api/health reports database status via stored procedure', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'ok' });
    expect(res.headers['x-correlation-id']).toBeTruthy();
  });

  test('inbound correlation ID is echoed back', async () => {
    const res = await request(app).get('/api/health').set('X-Correlation-ID', 'test-corr-12345');
    expect(res.headers['x-correlation-id']).toBe('test-corr-12345');
  });

  test('login succeeds with valid credentials and returns a bearer token', async () => {
    const res = await request(app).post('/api/auth/login').send({ userName: 'developer', password: 'Developer@123' });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ userName: 'developer', role: 'Developer' });
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  test('login with wrong password is rejected with a generic message and audited as Denied', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('X-Correlation-ID', 'bad-login-0001')
      .send({ userName: 'developer', password: 'wrong-password' });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: 'UNAUTHORIZED', message: 'Invalid user name or password.', correlationId: 'bad-login-0001' });
    if (fake) {
      const entry = fake.state.audit.find((a) => a.CorrelationID === 'bad-login-0001');
      expect(entry).toMatchObject({ ModuleName: 'Auth', ActionName: 'SignIn', Outcome: 'Denied' });
      expect(entry.Details).not.toContain('wrong-password');
    }
  });

  test('unknown user gets the same generic error', async () => {
    const res = await request(app).post('/api/auth/login').send({ userName: 'nobody', password: 'whatever1' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid user name or password.');
  });

  (USE_REAL_DB ? test.skip : test)('inactive user cannot sign in', async () => {
    const res = await request(app).post('/api/auth/login').send({ userName: 'disabled', password: 'Disabled@123' });
    expect(res.status).toBe(401);
  });

  test('missing fields return 400 with field details', async () => {
    const res = await request(app).post('/api/auth/login').send({ userName: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['userName', 'password']));
  });

  test('malformed JSON body returns 400, not 500', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"userName":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('protected routes require a bearer token', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(401);
    const bad = await request(app).get('/api/projects').set('Authorization', 'Bearer not-a-token');
    expect(bad.status).toBe(401);
  });

  test('GET /api/auth/me returns the signed-in user', async () => {
    const login = await request(app).post('/api/auth/login').send({ userName: 'developer', password: 'Developer@123' });
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.userName).toBe('developer');
  });

  test('unknown API route returns standard 404 error shape', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND', correlationId: expect.any(String) });
  });
});
