'use strict';

/** Rule 08 (OD-07): security headers, CORS allowlist, sign-in rate limit. */
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.RATE_LIMIT_SIGNIN_PER_MINUTE = '3';

const request = require('supertest');
const { buildTestApp, teardown } = require('../support/testApp');

const { app } = buildTestApp();
afterAll(teardown);

describe('Security middleware (Rule 08)', () => {
  test.each(['test', 'execute'])('procedure %s accepts photo-sized JSON and still requires authentication', async action => {
    const res = await request(app).post(`/api/project-sql-objects/3/allowed-procedures/1/${action}`)
      .send({ inputs: { Content: 'A'.repeat(2800000) }, confirmWrite: true });
    expect(res.status).toBe(401);
  });

  test('ordinary routes retain the 1 MB JSON limit', async () => {
    const res = await request(app).post('/api/auth/login').send({ userName: 'A'.repeat(1100000) });
    expect(res.status).toBe(413);
  });

  test('helmet security headers are set and x-powered-by is hidden', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['content-security-policy']).toMatch(/default-src 'self'/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  test('CORS allows a listed origin and does not allow others', async () => {
    const ok = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const other = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('sign-in attempts are rate limited per client and answer 429 with the standard error shape', async () => {
    const attempt = () => request(app).post('/api/auth/login').send({ userName: 'nobody', password: 'wrong' });
    for (let i = 0; i < 3; i += 1) expect((await attempt()).status).toBe(401);
    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.body.error).toMatchObject({ code: 'RATE_LIMITED' });
    expect(limited.body.error.correlationId).toBeTruthy();
  });
});
