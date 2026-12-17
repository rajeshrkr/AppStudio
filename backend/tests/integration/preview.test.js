'use strict';

/**
 * Browser preview API (Phase 4, FR-PRV-001/002): saved designs for the preview, REST calls and uploads
 * relayed to the project's Development API, write confirmation, host allowlist and audit.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { buildTestApp, loginAs, uniqueName, teardown } = require('../support/testApp');

const { app } = buildTestApp();
const SAMPLES = path.resolve(__dirname, '../../../samples/designs');
const sample = (f) => JSON.parse(fs.readFileSync(path.join(SAMPLES, f), 'utf8'));

let token;
let project;
let screen;
let api;
let apiUrl;
const seen = [];
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  // A tiny stand-in for the project's REST API.
  api = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('latin1');
      seen.push({ method: req.method, url: req.url, type: req.headers['content-type'] || '', body });
      res.setHeader('Content-Type', 'application/json');
      if (req.url.startsWith('/redirect')) {
        res.writeHead(302, { Location: 'http://169.254.169.254/' });
        return res.end();
      }
      if (req.url.startsWith('/fail')) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ error: { message: 'Title is required.' } }));
      }
      if (req.url.startsWith('/uploads')) return res.end(JSON.stringify({ fileId: 'F-1', name: (/filename="([^"]+)"/.exec(body) || [])[1] }));
      return res.end(JSON.stringify({ items: [{ id: 1 }], echo: req.url }));
    });
  });
  await new Promise((r) => api.listen(0, '127.0.0.1', r));
  apiUrl = `http://127.0.0.1:${api.address().port}`;

  token = await loginAs(app);
  project = (
    await request(app)
      .post('/api/projects')
      .set(auth())
      .send({ projectName: uniqueName('Preview'), status: 'Active' })
  ).body;
  await request(app).put(`/api/projects/${project.projectId}/settings`).set(auth()).send({ apiBaseUrlDev: apiUrl, apiBaseUrlTest: 'http://10.1.2.3:4100' });
  screen = (await request(app).post(`/api/projects/${project.projectId}/screens`).set(auth()).send({ screenName: 'New order', status: 'Active' })).body;
  const d = sample('new-work-order.design.json');
  d.screen.isInitial = true;
  const saved = await request(app).put(`/api/screens/${screen.screenId}/design`).set(auth()).send({ design: d });
  expect(saved.status).toBe(200);
});

afterAll(async () => {
  await new Promise((r) => api.close(r));
  await teardown();
});

describe('Preview data', () => {
  test('returns the saved designs and the environments, never secrets', async () => {
    const res = await request(app).get(`/api/projects/${project.projectId}/preview`).set(auth());
    expect(res.status).toBe(200);
    expect(res.body.screens.map((s) => [s.screenName, s.designVersionNo, s.design.screen.routeName])).toEqual([['New order', 1, 'new-work-order']]);
    expect(res.body.environments.development.apiBaseUrl).toBe(apiUrl);
    expect(JSON.stringify(res.body)).not.toMatch(/password|jwt/i);
  });

  test('needs a Studio sign-in', async () => {
    expect((await request(app).get(`/api/projects/${project.projectId}/preview`)).status).toBe(401);
  });
});

describe('Relayed REST calls', () => {
  const call = (body) => request(app).post(`/api/projects/${project.projectId}/preview/rest-calls`).set(auth()).send(body);

  test('a read is relayed with its query and returns the API answer', async () => {
    const res = await call({ environment: 'development', method: 'GET', path: '/sites', query: { customerId: 2 } });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 200, body: { items: [{ id: 1 }], echo: '/sites?customerId=2' } });
  });

  test('a write needs confirmation every time, then sends its JSON body', async () => {
    const refused = await call({ environment: 'development', method: 'POST', path: '/work-orders', body: { title: 'x' } });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('CONFIRMATION_REQUIRED');
    const ok = await call({ environment: 'development', method: 'POST', path: '/work-orders', body: { title: 'x' }, confirmWrite: true });
    expect(ok.body.status).toBe(200);
    expect(seen.at(-1)).toMatchObject({ method: 'POST', url: '/work-orders', type: 'application/json', body: '{"title":"x"}' });
  });

  test('API errors come back as the API answered them', async () => {
    const res = await call({ environment: 'development', method: 'POST', path: '/fail', body: {}, confirmWrite: true });
    expect(res.body).toEqual({ status: 400, body: { error: { message: 'Title is required.' } } });
  });

  test('paths outside the base URL, hosts not allowed and redirects are refused', async () => {
    expect((await call({ environment: 'development', method: 'GET', path: '//169.254.169.254/' })).status).toBe(400);
    const host = await call({ environment: 'testing', method: 'GET', path: '/x' });
    expect(host.status).toBe(403);
    expect(host.body.error.message).toMatch(/PREVIEW_ALLOWED_HOSTS/);
    const redirect = await call({ environment: 'development', method: 'GET', path: '/redirect' });
    expect(redirect.body.status).toBe(502);
  });

  test('uploads are sent as multipart/form-data', async () => {
    const res = await request(app)
      .post(`/api/projects/${project.projectId}/preview/uploads`)
      .set(auth())
      .send({
        environment: 'development',
        target: { method: 'POST', path: '/uploads', field: 'file' },
        file: { name: 'belt.pdf', mimeType: 'application/pdf', contentBase64: Buffer.from('%PDF-1.4').toString('base64') },
        confirmWrite: true,
      });
    expect(res.body).toEqual({ status: 200, body: { fileId: 'F-1', name: 'belt.pdf' } });
    expect(seen.at(-1).type).toMatch(/^multipart\/form-data; boundary=/);
    expect(seen.at(-1).body).toContain('%PDF-1.4');
  });

  test('calls are audited with method and path only', async () => {
    const res = await request(app).get(`/api/projects/${project.projectId}/audit-logs`).set(auth()).query({ module: 'Preview', pageSize: 50 });
    expect(res.status).toBe(200);
    const rows = res.body.items;
    const actions = rows.map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['RestRead', 'RestWrite', 'Upload']));
    const text = JSON.stringify(rows);
    expect(text).toContain('GET /sites');
    expect(text).not.toContain('customerId=2');
    expect(text).not.toContain('"title"');
  });
});

describe('Custom JavaScript sandbox worker (FR-WF-003)', () => {
  test('is served without sign-in, with a CSP that allows eval only inside the worker and no network', async () => {
    const res = await request(app).get('/api/preview-sandbox/script-worker.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'");
    expect(res.text).toContain("'fetch', 'XMLHttpRequest', 'WebSocket'");
    expect(res.text).toContain("self.postMessage({ type: 'call', id, method, args: payload })");
  });

  test('the Studio pages keep the strict policy (no eval)', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['content-security-policy']).not.toMatch(/unsafe-eval/);
  });
});
