'use strict';

/**
 * Builds the Express app for integration tests.
 * Default: in-memory procedure emulator. TEST_DB=real: the real SQL Server configured in .env
 * (requires the database deployed and a user created with
 *  STUDIO_USER_PASSWORD=Developer@123 npm run user:create -- --user developer).
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-value-at-least-32-characters';

const request = require('supertest');
const { setProcedureExecutor } = require('../../src/shared/db/procedureClient');
const { createFakeProcedureExecutor } = require('./fakeProcedureExecutor');
const { createApp } = require('../../src/app');
const { setBusinessDbClient } = require('../../src/features/gateway/businessDbClient');
const { createFakeBusinessDb } = require('./fakeBusinessDb');

const USE_REAL_DB = process.env.TEST_DB === 'real';

/**
 * The gateway's business database is always the in-memory sample here (also with TEST_DB=real),
 * so gateway rules are tested the same way everywhere. options.business is passed to createFakeBusinessDb.
 */
function buildTestApp(options = {}) {
  let fake = null;
  if (!USE_REAL_DB) {
    fake = createFakeProcedureExecutor();
    setProcedureExecutor(fake);
  }
  const business = createFakeBusinessDb(options.business);
  setBusinessDbClient(business);
  return { app: createApp(), fake, business };
}

async function loginAs(app, userName = 'developer', password = 'Developer@123') {
  const res = await request(app).post('/api/auth/login').send({ userName, password });
  if (res.status !== 200) throw new Error(`Login failed in test setup: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token;
}

const uniqueName = (prefix) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function teardown() {
  if (USE_REAL_DB) await require('../../src/shared/db/pool').closePool();
}

module.exports = { buildTestApp, loginAs, uniqueName, teardown, USE_REAL_DB };
