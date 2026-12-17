'use strict';

/**
 * Design time (Test SP in the SP Workspace, detail / dropdown setup) always runs the procedure directly on the
 * development database; only run time (Preview /execute, apps) follows Project > Execution Mode.
 */
const express = require('express');
const request = require('supertest');

jest.mock('../../src/shared/security/authenticate', () => ({
  authenticate: (req, res, next) => {
    req.user = { userId: 5, role: 'Project Manager', userName: 'pm' };
    req.correlationId = 'c1';
    next();
  },
  requireRole: () => (req, res, next) => next(),
}));
jest.mock('../../src/shared/security/projectAccess', () => ({ checkProject: jest.fn().mockResolvedValue(true) }));
jest.mock('../../src/shared/db/procedureClient', () => ({
  executeProcedure: jest.fn(async () => ({ recordsets: [[{ AllowedProcedureID: 7, ConnectionID: 1, SchemaName: 'dbo', ProcedureName: 'Approver_Login_sp' }]] })),
  executeProcedureSingle: jest.fn(),
  param: { int: (n, v) => ({ n, v }), nvarchar: (n, v) => ({ n, v }), bit: (n, v) => ({ n, v }) },
}));
jest.mock('../../src/features/genericApi/genericApiService', () => ({
  executionMode: jest.fn(async () => 'GENERIC_API'),
  findAllowedProcedure: jest.fn(async () => ({ AllowedProcedureID: 7, SchemaName: 'dbo', ProcedureName: 'Approver_Login_sp' })),
  executeAllowed: jest.fn(async () => ({ resultSets: [], via: 'generic' })),
}));
jest.mock('../../src/features/projects/projectSqlTestService', () => ({ run: jest.fn(async () => ({ resultSets: [], via: 'direct', rolledBack: true })) }));

const genericApi = require('../../src/features/genericApi/genericApiService');
const sqlTest = require('../../src/features/projects/projectSqlTestService');
const { errorHandler } = require('../../src/shared/errors/errorHandler');

function app() {
  const a = express();
  a.use(express.json());
  a.use('/api/project-sql-objects', require('../../src/features/projects/projectSqlObjectRoutes'));
  a.use(errorHandler);
  return a;
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.RNLCS_ENABLE_SQL_TEST = 'true';
});

test('Test SP (design time) runs directly on SQL even when the project uses the Generic API', async () => {
  const res = await request(app()).post('/api/project-sql-objects/8/allowed-procedures/7/test').send({ inputs: { ApproverCode: 'stet', Password: 'x' } });
  expect(res.status).toBe(200);
  expect(res.body.via).toBe('direct');
  expect(sqlTest.run).toHaveBeenCalledWith(expect.anything(), 8, expect.objectContaining({ ProcedureName: 'Approver_Login_sp' }), { ApproverCode: 'stet', Password: 'x' }, { persist: false, identity: null });
  expect(genericApi.executeAllowed).not.toHaveBeenCalled();
});

test('Preview (run time) follows the execution mode: Generic API', async () => {
  const res = await request(app()).post('/api/project-sql-objects/8/allowed-procedures/7/execute').send({ inputs: { ApproverCode: 'M01625' }, confirmWrite: true });
  expect(res.status).toBe(200);
  expect(res.body.via).toBe('generic');
  expect(sqlTest.run).not.toHaveBeenCalled();
});

test('Preview in Direct SP mode runs on SQL', async () => {
  genericApi.executionMode.mockResolvedValueOnce('DIRECT_SP');
  const res = await request(app()).post('/api/project-sql-objects/8/allowed-procedures/7/execute').send({ inputs: {}, confirmWrite: true });
  expect(res.body.via).toBe('direct');
  expect(sqlTest.run).toHaveBeenCalledWith(expect.anything(), 8, expect.anything(), {}, { persist: true, identity: null });
});
