'use strict';
jest.mock('mssql', () => ({ ConnectionPool: jest.fn(), NVarChar: jest.fn() }));
jest.mock('../../src/shared/db/procedureClient', () => ({
  executeProcedureSingle: jest.fn(), param: { int: jest.fn() }
}));
const crypto = require('node:crypto');
const sql = require('mssql');
const { executeProcedureSingle } = require('../../src/shared/db/procedureClient');
const { describeProcedure } = require('../../src/features/projects/projectSqlConnectionService');
let pool, request;
const previousKey = process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY;
beforeEach(() => {
  jest.clearAllMocks();
  process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY = 'ab'.repeat(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY, 'hex'), iv);
  const encrypted = Buffer.concat([cipher.update('test-password'), cipher.final()]);
  executeProcedureSingle.mockResolvedValue({ PasswordEncrypted: [iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join(':') });
  request = { input: jest.fn().mockReturnThis(), query: jest.fn() };
  pool = { connect: jest.fn(), request: () => request, close: jest.fn().mockResolvedValue() };
  sql.ConnectionPool.mockImplementation(() => pool);
});
afterAll(() => {
  if (previousKey === undefined) delete process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY;
  else process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY = previousKey;
});
test.each(['CREATE PROCEDURE dbo.Review AS SELECT 1', null])('returns definition %j without executing the procedure', async definition => {
  request.query.mockResolvedValue({ recordset: [{ definition }] });
  await expect(describeProcedure({}, 1, 2, 'dbo', 'Review', { includeDefinition: true })).resolves.toEqual({ definition });
  expect(request.input).toHaveBeenCalledWith('schema', undefined, 'dbo');
  expect(request.input).toHaveBeenCalledWith('name', undefined, 'Review');
  expect(request.query.mock.calls[0][0]).toContain('sys.sql_modules');
  expect(pool.close).toHaveBeenCalledTimes(1);
});
test('rejects invisible or missing procedures and closes the connection', async () => {
  request.query.mockResolvedValue({ recordset: [] });
  await expect(describeProcedure({}, 1, 2, 'dbo', 'Missing', { includeDefinition: true })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  expect(pool.close).toHaveBeenCalledTimes(1);
});
test('rejects connections outside the project before opening SQL', async () => {
  executeProcedureSingle.mockResolvedValue(null);
  await expect(describeProcedure({}, 1, 2, 'dbo', 'Review', { includeDefinition: true })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  expect(sql.ConnectionPool).not.toHaveBeenCalled();
});
