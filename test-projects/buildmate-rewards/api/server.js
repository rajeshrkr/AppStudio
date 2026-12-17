#!/usr/bin/env node
'use strict';
/**
 * BuildMate Rewards reference Generic API (no dependencies). It answers the Studio's default Generic API contract:
 *
 *   POST /   { "procedureName": "dbo.MobileCodeSample_BM_Home_Get_sp", "parameters": { "UserID": "98...", "DeviceID": "..." } }
 *   200      { "resultSets": [ { "rows": [ ... ] } ], "outputParameters": {}, "returnValue": 0, "message": "" }
 *
 * The procedures run on the in-memory mock (../mock/buildMateMock.js), so this is a demo, not a production service.
 * Your company's Generic API does the same against SQL Server (sql/BuildMateRewards.sql): it receives the procedure
 * name and parameters, runs only procedures it allows, and returns the result sets.
 *
 *   PORT=8090 API_KEY=change-me node test-projects/buildmate-rewards/api/server.js
 *
 * API_KEY (optional): when set, every call needs the header "X-API-Key: <key>" (Project > Execution Mode > Generic API,
 * sign-in type API key, header X-API-Key). Only procedures named MobileCodeSample_BM_* on the app list are run.
 * Check it with:  curl -s localhost:8090 -H 'content-type: application/json' \
 *                   -d '{"procedureName":"dbo.MobileCodeSample_BM_Reward_List_sp","parameters":{}}'
 */
const http = require('node:http');
const mock = require('../mock/buildMateMock');

const PORT = Number(process.env.PORT) || 8090;
const KEY = process.env.API_KEY || '';
const ALLOWED = new Set(mock.PROCEDURES);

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

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/health') return send(res, 200, { status: 'ok' });
    if (req.method !== 'POST') return send(res, 405, { message: 'Use POST.' });
    if (KEY && req.headers['x-api-key'] !== KEY) return send(res, 401, { message: 'Not authorized.' });
    const body = await readJson(req);
    const name = String(body.procedureName || '').replace(/^\[?dbo\]?\./i, '').replace(/[[\]]/g, '');
    if (!ALLOWED.has(name)) return send(res, 403, { message: `Procedure ${name || '(none)'} is not allowed.` });
    const parameters = body.parameters && typeof body.parameters === 'object' && !Array.isArray(body.parameters) ? body.parameters : {};
    const { resultSets } = mock.execute(name, parameters);
    send(res, 200, { resultSets: resultSets.map((rs) => ({ rows: rs.rows })), outputParameters: {}, returnValue: 0, message: '' });
  } catch (e) {
    send(res, 500, { message: e.message });
  }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`BuildMate Rewards Generic API on http://localhost:${PORT} (${KEY ? 'X-API-Key required' : 'no key'})`));
}
module.exports = { server };
