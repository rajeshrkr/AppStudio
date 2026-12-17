'use strict';

jest.mock('mssql', () => ({ MAX: 65535, ConnectionPool: jest.fn(), NVarChar: jest.fn(length => ({ length })), VarChar: jest.fn(length => ({ length })), Transaction: jest.fn(), Request: jest.fn() }));
jest.mock('../../src/shared/db/procedureClient', () => ({
  executeProcedureSingle: jest.fn(),
  param: { int: jest.fn(), nvarchar: jest.fn() },
}));
jest.mock('../../src/features/projects/projectSqlConnectionService', () => ({ decrypt: () => 'secret' }));

const sql = require('mssql');
const { executeProcedureSingle } = require('../../src/shared/db/procedureClient');
const { run } = require('../../src/features/projects/projectSqlTestService');

let pool;
let log;
beforeEach(() => {
  jest.clearAllMocks();
  executeProcedureSingle.mockResolvedValueOnce({ IsActive: true, DatabaseName: 'test' })
    .mockResolvedValueOnce({ IsAllowed: true });
  pool = { connect: jest.fn(), close: jest.fn().mockResolvedValue() };
  sql.ConnectionPool.mockImplementation(() => pool);
  log = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => log.mockRestore());

test.each([
  [{ code: 'ELOGIN' }, 422, 'SQL_LOGIN_FAILED'],
  [{ code: 'ESOCKET' }, 503, 'PROJECT_SQL_UNAVAILABLE'],
  [{ code: 'ETIMEOUT' }, 504, 'SQL_TEST_TIMEOUT'],
  [{ code: 'EREQUEST', number: 229 }, 403, 'SQL_TEST_PERMISSION_DENIED'],
  [{ code: 'EREQUEST', originalError: { info: { number: 2812 } } }, 422, 'SQL_PROCEDURE_NOT_FOUND'],
  [{ code: 'EREQUEST', number: 201 }, 422, 'SQL_TEST_PARAMETERS_INVALID'],
  [{ code: 'EREQUEST', number: 266 }, 422, 'SQL_TRANSACTION_MISMATCH'],
  // The procedure's own THROW text is a message for the user (shown); an unknown SQL error is not.
  [{ code: 'EREQUEST', number: 50000 }, 400, 'VALIDATION_ERROR'],
  [{ code: 'EREQUEST', number: 8623 }, 502, 'SQL_TEST_FAILED'],
])('returns safe diagnostics for %j and closes the pool', async (error, statusCode, code) => {
  pool.connect.mockRejectedValue({ ...error, message: 'sensitive submitted value' });
  await expect(run({}, 2, { SchemaName: 'dbo', ProcedureName: 'Login', ConnectionID: 1 }, {}))
    .rejects.toMatchObject({ statusCode, code });
  expect(pool.close).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(log.mock.calls)).not.toContain('sensitive submitted value');
});

function mockMetadata(rows) {
  const metadataRequest = { input: jest.fn().mockReturnThis(), query: jest.fn().mockResolvedValue({ recordset: rows }) };
  pool.request = () => metadataRequest;
  const tx = { begin: jest.fn().mockResolvedValue(), rollback: jest.fn().mockResolvedValue() };
  sql.Transaction.mockImplementation(() => tx);
  const request = { input: jest.fn(), execute: jest.fn().mockResolvedValue({ recordsets: [[{ EmployeeID: 1 }]] }) };
  sql.Request.mockImplementation(() => request);
  return { tx, request };
}

const procedure = { SchemaName: 'dbo', ProcedureName: 'MobileCode_Visitor_EmployeeList_sp', ConnectionID: 1 };

test('executes a visible procedure with no parameters and rolls back', async () => {
  const { tx, request } = mockMetadata([{ name: null, type: null }]);
  const response = await run({}, 3, procedure, {});
  expect(request.execute).toHaveBeenCalledWith('dbo.MobileCode_Visitor_EmployeeList_sp');
  expect(request.input).not.toHaveBeenCalled();
  expect(tx.rollback).toHaveBeenCalledTimes(1);
  expect(response.resultSets[0].rows).toEqual([{ EmployeeID: 1 }]);
  expect(pool.close).toHaveBeenCalledTimes(1);
});

test('rejects a missing or invisible procedure before execution', async () => {
  const { request } = mockMetadata([]);
  await expect(run({}, 3, procedure, {})).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  expect(request.execute).not.toHaveBeenCalled();
  expect(pool.close).toHaveBeenCalledTimes(1);
});

test('rejects extra inputs for a procedure with no parameters', async () => {
  const { request } = mockMetadata([{ name: null, type: null }]);
  await expect(run({}, 3, procedure, { Unexpected: 'value' })).rejects.toMatchObject({ message: 'Unknown or output-only parameter' });
  expect(request.execute).not.toHaveBeenCalled();
});

test('continues binding declared parameters', async () => {
  const { request } = mockMetadata([{ name: '@Search', type: 'nvarchar', maxLength: 100, isOutput: false }]);
  await run({}, 3, procedure, { Search: 'Alex' });
  expect(request.input).toHaveBeenCalledWith('Search', expect.anything(), 'Alex');
  expect(request.execute).toHaveBeenCalledTimes(1);
});

test('confirmed preview execution does not wrap or roll back procedure transactions', async () => {
  const request = { input: jest.fn().mockReturnThis(),
    query: jest.fn().mockResolvedValue({ recordset: [{ name: null }] }),
    execute: jest.fn().mockResolvedValue({ recordsets: [[{ PassID: 42 }]] }) };
  pool.request = () => request;
  const response = await run({}, 3, procedure, {}, { persist: true });
  expect(sql.Transaction).not.toHaveBeenCalled();
  expect(request.execute).toHaveBeenCalledTimes(1);
  expect(response.resultSets[0].rows).toEqual([{ PassID: 42 }]);
  expect(response.warning).toContain('changes were not rolled back');
  expect(pool.close).toHaveBeenCalledTimes(1);
});

test.each(['nvarchar', 'varchar'])('preserves full base64 content for %s(MAX)', async type => {
  const content = 'A'.repeat(2800000);
  const { request } = mockMetadata([{ name: '@Content', type, maxLength: -1, isOutput: false }]);
  await run({}, 3, procedure, { Content: content });
  const sqlType = type === 'nvarchar' ? sql.NVarChar : sql.VarChar;
  expect(sqlType).toHaveBeenCalledWith(sql.MAX);
  expect(request.input).toHaveBeenCalledWith('Content', { length: sql.MAX }, content);
  expect(request.execute).toHaveBeenCalledTimes(1);
});

test.each([['nvarchar', 200, 100], ['varchar', 200, 200]])('rejects oversized fixed-length %s inputs before execution', async (type, maxLength, characters) => {
  const { request } = mockMetadata([{ name: '@FileName', type, maxLength, isOutput: false }]);
  await expect(run({}, 3, procedure, { FileName: 'A'.repeat(characters + 1) })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  expect(request.execute).not.toHaveBeenCalled();
});

test('bounds MAX inputs instead of accepting unbounded text', async () => {
  const { request } = mockMetadata([{ name: '@Content', type: 'nvarchar', maxLength: -1, isOutput: false }]);
  await expect(run({}, 3, procedure, { Content: 'A'.repeat(7 * 1024 * 1024 + 1) })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  expect(request.execute).not.toHaveBeenCalled();
});

test('Admin details: procedure, SQL number and object names are attached; the user message names the procedure only for unknown errors', async () => {
  pool.connect.mockRejectedValue({ code: 'EREQUEST', number: 515, procName: 'Visit_Save', lineNumber: 12, message: "Cannot insert the value NULL into column 'VisitorName', table 'ERP.dbo.Visit'; column does not allow nulls. INSERT fails." });
  const err = await run({}, 2, { SchemaName: 'dbo', ProcedureName: 'Visit_Save', ConnectionID: 1 }, {}).catch((e) => e);
  expect(err).toMatchObject({ statusCode: 400, code: 'REQUIRED_VALUE_MISSING' });
  expect(err.message).not.toMatch(/VisitorName|Visit_Save/);
  expect(err.technical).toMatchObject({ source: 'Project database', procedure: 'dbo.Visit_Save', sqlNumber: 515, sqlLine: 12, column: 'VisitorName', table: 'ERP.dbo.Visit' });
});

test('app session identity: fills declared @UserID / @DeviceID, ignores values the app sent, skips undeclared ones', async () => {
  const { request } = mockMetadata([
    { name: '@ShowID', type: 'int', maxLength: 4, isOutput: false },
    { name: '@UserID', type: 'nvarchar', maxLength: 256, isOutput: false },
  ]);
  await run({}, 3, procedure, { ShowID: 5, UserID: 'someone-else', deviceid: 'fake' }, { identity: { userId: 'M01625', deviceId: 'dev-12345678' } });
  expect(request.input.mock.calls.find((c) => c[0] === 'ShowID')[2]).toBe(5);
  expect(request.input).toHaveBeenCalledWith('UserID', expect.anything(), 'M01625');
  expect(request.input).not.toHaveBeenCalledWith('UserID', expect.anything(), 'someone-else');
  expect(request.input.mock.calls.map((c) => c[0])).not.toContain('DeviceID');
});
