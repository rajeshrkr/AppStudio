'use strict';

/**
 * DEMO HARNESS ONLY - runs the backend with the in-memory procedure emulator so the Studio UI
 * can be explored without SQL Server. Logins: developer / Developer@123, admin / Admin@123 (Administrator).
 * Never use for real work: nothing is persisted.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'demo-only-secret-value-at-least-32-characters';
process.env.GATEWAY_PUBLIC_URL_DEV = process.env.GATEWAY_PUBLIC_URL_DEV || `http://localhost:${process.env.PORT || 4000}`;

const { setProcedureExecutor } = require('../../src/shared/db/procedureClient');
const { createFakeProcedureExecutor } = require('./fakeProcedureExecutor');

const { setBusinessDbClient } = require('../../src/features/gateway/businessDbClient');
const { createFakeBusinessDb, seedGatewayDemo } = require('./fakeBusinessDb');

const executor = createFakeProcedureExecutor({ seedDemoData: true });
setProcedureExecutor(executor);
// Phase 3: in-memory sample business database (Development only) with the J2 operations registered.
const business = createFakeBusinessDb({ configured: ['Development'] });
setBusinessDbClient(business);
seedGatewayDemo(executor, business).catch((err) => console.error('[demo] gateway seed failed', err));
console.warn('[demo] Using IN-MEMORY stored procedure emulator. Data is not persisted.');
require('../../src/server');
