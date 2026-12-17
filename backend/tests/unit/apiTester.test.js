'use strict';

/**
 * API Tester: any http(s) address from the Studio server, Admin / Project Manager only, audit without query,
 * headers or body; redirects, gzip, timeouts, size cap, network errors.
 */
process.env.JWT_SECRET = 'unit-test-secret-value-at-least-32-characters';

const mockAudit = [];
jest.mock('../../src/features/audit/auditService', () => ({ recordAudit: jest.fn(async (entry) => mockAudit.push(entry)) }));

const http = require('http');
const zlib = require('zlib');
const express = require('express');
const request = require('supertest');
const { authenticate, requireRole, signToken } = require('../../src/shared/security/authenticate');
const { errorHandler } = require('../../src/shared/errors/errorHandler');
const tester = require('../../src/features/apiTester/apiTesterService');

let server;
let base;
beforeAll(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      if (u.pathname === '/json') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', 'X-Test': 'yes' });
        return res.end(zlib.gzipSync(JSON.stringify({ hello: 'world', q: u.searchParams.get('id') })));
      }
      if (u.pathname === '/echo') {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ method: req.method, contentType: req.headers['content-type'], auth: req.headers.authorization || null, body: raw }));
      }
      if (u.pathname === '/moved') {
        res.writeHead(302, { Location: '/echo' });
        return res.end();
      }
      if (u.pathname === '/slow') return setTimeout(() => res.end('late'), 2500);
      if (u.pathname === '/big') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        return res.end('x'.repeat(tester.MAX_RESPONSE_BYTES + 1000));
      }
      if (u.pathname === '/png') {
        res.writeHead(200, { 'Content-Type': 'image/png' });
        return res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('not here');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));
beforeEach(() => mockAudit.splice(0));

const app = express();
app.use(express.json({ limit: '8mb' }));
app.use('/api/api-tester', authenticate, requireRole('Admin', 'Project Manager'), require('../../src/features/apiTester/apiTesterRoutes'));
app.use(errorHandler);
const token = (role) => `Bearer ${signToken({ userId: role.length, userName: role.toLowerCase().replace(/ /g, ''), displayName: role, role })}`;
const send = (payload, role = 'Project Manager') => request(app).post('/api/api-tester/send').set('Authorization', token(role)).send(payload);

test('only Admin and Project Manager may call', async () => {
  expect((await send({ method: 'GET', url: `${base}/json` }, 'Developer')).status).toBe(403);
  expect((await send({ method: 'GET', url: `${base}/json` }, 'Admin')).status).toBe(200);
  expect((await request(app).post('/api/api-tester/send').send({ method: 'GET', url: `${base}/json` })).status).toBe(401);
});

test('GET: gzip decoded, headers listed, audit has host and path only', async () => {
  const r = await send({ method: 'GET', url: `${base}/json?id=SECRET-123`, headers: [{ key: 'X-Api-Key', value: 'k-999' }] });
  expect(r.body).toMatchObject({ ok: true, status: 200, statusText: 'OK', contentType: 'application/json; charset=utf-8', truncated: false });
  expect(JSON.parse(r.body.body)).toEqual({ hello: 'world', q: 'SECRET-123' });
  expect(r.body.headers).toContainEqual(['X-Test', 'yes']);
  expect(mockAudit).toHaveLength(1);
  expect(mockAudit[0]).toMatchObject({ module: 'API Tester', action: 'GET', outcome: 'Success', details: { host: new URL(base).host, path: '/json', status: 200 } });
  expect(JSON.stringify(mockAudit[0])).not.toMatch(/SECRET-123|k-999/);
});

test('POST body and headers reach the server; 302 is followed as GET', async () => {
  const r = await send({ method: 'POST', url: `${base}/echo`, headers: [{ key: 'Content-Type', value: 'application/json' }, { key: 'Authorization', value: 'Bearer abc' }], body: '{"a":1}' });
  expect(r.body.status).toBe(201);
  expect(JSON.parse(r.body.body)).toEqual({ method: 'POST', contentType: 'application/json', auth: 'Bearer abc', body: '{"a":1}' });
  const moved = await send({ method: 'POST', url: `${base}/moved`, body: 'x' });
  expect(moved.body).toMatchObject({ ok: true, status: 201, method: 'GET', redirects: [{ status: 302, from: `${base}/moved`, to: `${base}/echo` }] });
  const notFollowed = await send({ method: 'GET', url: `${base}/moved`, followRedirects: false });
  expect(notFollowed.body).toMatchObject({ status: 302, redirects: [] });
});

test('4xx is a normal answer; binary comes back as base64', async () => {
  const r = await send({ method: 'GET', url: `${base}/nothing` });
  expect(r.body).toMatchObject({ ok: true, status: 404, body: 'not here' });
  expect(mockAudit[0].outcome).toBe('Failed');
  expect((await send({ method: 'GET', url: `${base}/png` })).body).toMatchObject({ contentType: 'image/png', bodyBase64: 'iVBORw==' });
});

test('timeout, unknown host, refused port, size cap', async () => {
  const slow = await send({ method: 'GET', url: `${base}/slow`, timeoutSeconds: 1 });
  expect(slow.body).toMatchObject({ ok: false, code: 'TIMEOUT', error: 'No answer within 1 seconds.' });
  const refused = await send({ method: 'GET', url: 'http://127.0.0.1:1/' });
  expect(refused.body).toMatchObject({ ok: false, code: 'ECONNREFUSED' });
  const big = await send({ method: 'GET', url: `${base}/big` });
  expect(big.body).toMatchObject({ ok: true, truncated: true, sizeBytes: tester.MAX_RESPONSE_BYTES });
}, 15000);

test('bad addresses and headers are refused', async () => {
  const msg = async (p) => (await send(p)).body.error.message;
  expect(await msg({ method: 'GET', url: 'ftp://example.com/x' })).toBe('Only http:// and https:// addresses can be called.');
  expect(await msg({ method: 'GET', url: 'example.com' })).toMatch(/Enter a full address/);
  expect(await msg({ method: 'GET', url: 'https://u:p@example.com' })).toMatch(/Auth \(Basic\)/);
  expect(await msg({ method: 'GET', url: `${base}/json`, headers: [{ key: 'Host', value: 'evil' }] })).toBe('The "Host" header is set automatically.');
  expect(await msg({ method: 'GET', url: `${base}/json`, headers: [{ key: 'X-A', value: 'a\r\nX-B: b' }] })).toMatch(/line breaks/);
  expect((await send({ method: 'TRACE', url: `${base}/json` })).status).toBe(400);
});
