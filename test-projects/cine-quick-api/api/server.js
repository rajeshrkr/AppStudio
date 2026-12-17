#!/usr/bin/env node
'use strict';
/**
 * CineQuick reference REST API (no dependencies). Keeps the data in memory (the CineQuick mock), so it is a demo,
 * not a production service. Replace it with your real API as long as it keeps the contract in ../endpoints.js.
 *
 *   PORT=8080 API_TOKEN=some-secret node test-projects/cine-quick-api/api/server.js
 *
 * API_TOKEN (optional): when set, every call needs "Authorization: Bearer <token>".
 * Studio only calls public HTTPS hosts without a port, so run this behind an HTTPS reverse proxy / hosting service
 * (not localhost). Check it first with:  curl http://localhost:8080/movies
 */
const http = require('node:http');
const { URL } = require('node:url');
const mock = require('../../cine-quick/mock/cineQuickMock');
const { ENDPOINTS } = require('../endpoints');

const PORT = Number(process.env.PORT) || 8080;
const TOKEN = process.env.API_TOKEN || '';
const ROUTES = new Map(ENDPOINTS.map((e) => [`${e.method} ${e.path}`, e]));

function send(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 100000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Body must be JSON.'));
      }
    });
    req.on('error', reject);
  });
}

/** Runs one endpoint. CustomerID is the signed-in mobile number (the procedures call it UserID). */
function run(endpoint, input) {
  const { CustomerID, ...rest } = input;
  const inputs = { ...rest, ...(endpoint.identity ? { UserID: CustomerID ? String(CustomerID) : null } : {}), DeviceID: 'REST-API' };
  const { resultSets } = mock.execute(endpoint.proc, inputs);
  const rows = (resultSets[0] && resultSets[0].rows) || [];
  if (endpoint.reply === 'list') return rows;
  if (rows[0]) return rows[0];
  return { MsgCode: 1, MsgDesc: 'Not found.' };
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { status: 'ok' });
    if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) return send(res, 401, { MsgCode: 1, MsgDesc: 'Unauthorized.' });
    const endpoint = ROUTES.get(`${req.method} ${url.pathname}`);
    if (!endpoint) return send(res, 404, { MsgCode: 1, MsgDesc: 'Unknown endpoint.' });
    const input = req.method === 'GET' ? Object.fromEntries(url.searchParams) : await readJson(req);
    return send(res, 200, run(endpoint, input));
  } catch (error) {
    return send(res, 400, { MsgCode: 1, MsgDesc: error.message });
  }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`CineQuick API on port ${PORT} (${ENDPOINTS.length} endpoints${TOKEN ? ', bearer token required' : ', no token'})`));
}
module.exports = { server, run };
