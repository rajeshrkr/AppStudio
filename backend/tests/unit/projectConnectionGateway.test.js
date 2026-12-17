'use strict';

/**
 * V9 Increment 4: a mapped operation runs on the project's own SQL connection (matching DataSourceName);
 * without an active connection of that name it falls back to the legacy GATEWAY_<ENV>_DB_* database.
 */
process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY = 'a'.repeat(64);

const calls = [];
const rows = {};
jest.mock('../../src/shared/db/procedureClient', () => {
  const actual = jest.requireActual('../../src/shared/db/procedureClient');
  return {
    ...actual,
    executeProcedure: jest.fn(async (name) => {
      calls.push(name);
      return { recordsets: [[]], rowsAffected: [1] };
    }),
    executeProcedureSingle: jest.fn(async (name) => {
      calls.push(name);
      return rows[name] || null;
    }),
  };
});

const crypto = require('node:crypto');
const { executeOperation } = require('../../src/features/gateway/executionService');
const { setBusinessDbClient } = require('../../src/features/gateway/businessDbClient');

function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY, 'hex'), iv);
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), body.toString('hex')].join(':');
}

const targets = [];
setBusinessDbClient({
  isConfigured: () => true,
  execute: async (target) => {
    targets.push(target);
    return { resultSets: [{ columns: [], rows: [{ ok: 1 }], rowCount: 1, truncated: false }], outputParameters: {}, returnValue: 0 };
  },
});

const req = { user: { userId: 7, userName: 'pm', role: 'Project Manager' }, correlationId: 'c-1', ip: '127.0.0.1' };
const operationRow = {
  OperationID: 11,
  OperationKey: 'orders.list',
  ProcedureName: 'dbo.Order_List',
  Environment: 'Development',
  AccessType: 'Read',
  RiskLevel: 'Low',
  AllowedRoles: 'Project Manager,Developer',
  TimeoutSeconds: 30,
  ParametersJson: '[]',
};

beforeEach(() => {
  calls.length = 0;
  targets.length = 0;
  rows.MobileCode_GatewayOperation_GetByKeysp = operationRow;
  rows.MobileCode_Access_Project_sp = { Allowed: true };
  rows.MobileCode_ProjectSqlObjectMap_Checksp = { Allowed: true };
});

const run = () => executeOperation({ environment: 'development', operationKey: 'orders.list', parameters: {}, projectId: 3 }, req);

test('runs on the project connection with the decrypted password', async () => {
  rows.MobileCode_ProjectSqlObjectMap_ResolveConnectionsp = {
    MapID: 1,
    DataSourceName: 'OrderList',
    ConnectionID: 5,
    ConnectionName: 'Orders DB',
    ServerName: 'sql01',
    PortNumber: 1433,
    DatabaseName: 'Orders',
    LoginName: 'app_reader',
    PasswordEncrypted: encrypt('S3cret!'),
    EncryptConnection: true,
    TrustServerCertificate: false,
  };
  const res = await run();
  expect(res.resultSets[0].rows).toEqual([{ ok: 1 }]);
  expect(targets).toHaveLength(1);
  expect(targets[0]).toMatchObject({ label: 'project connection "Orders DB"', db: { server: 'sql01', database: 'Orders', user: 'app_reader', password: 'S3cret!', encrypt: true } });
  expect(targets[0].key).toMatch(/^project:3:5:[0-9a-f]{16}$/);
  expect(calls).toContain('MobileCode_ProjectSqlObjectMap_ResolveConnectionsp');
});

test('a changed connection gets a new pool key', async () => {
  const base = { MapID: 1, DataSourceName: 'OrderList', ConnectionID: 5, ConnectionName: 'Orders DB', ServerName: 'sql01', PortNumber: 1433, DatabaseName: 'Orders', LoginName: 'a', EncryptConnection: true, TrustServerCertificate: false };
  rows.MobileCode_ProjectSqlObjectMap_ResolveConnectionsp = { ...base, PasswordEncrypted: encrypt('one') };
  await run();
  rows.MobileCode_ProjectSqlObjectMap_ResolveConnectionsp = { ...base, PasswordEncrypted: encrypt('two') };
  await run();
  expect(targets[0].key).not.toBe(targets[1].key);
});

test('mapping without an active connection: legacy environment database', async () => {
  rows.MobileCode_ProjectSqlObjectMap_ResolveConnectionsp = { MapID: 1, DataSourceName: 'OrderList', ConnectionID: null };
  await run();
  expect(targets).toEqual(['Development']);
});

test('not mapped to the project: refused before any database call', async () => {
  rows.MobileCode_ProjectSqlObjectMap_Checksp = { Allowed: false };
  await expect(run()).rejects.toMatchObject({ message: 'SQL operation is not mapped to this project.' });
  expect(targets).toEqual([]);
});
