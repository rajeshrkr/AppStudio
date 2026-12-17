import { beforeEach, expect, test, vi } from 'vitest';
vi.mock('../../../shared/api/httpClient', () => ({ http: { get: vi.fn(), post: vi.fn() } }));
import { http } from '../../../shared/api/httpClient';
import { runProjectProcedure } from './previewDataSources';

const args = { projectId: 3, environment: 'development', operationId: '1:dbo.CreatePass', parameters: { VisitorName: 'Test' } };
beforeEach(() => {
  vi.clearAllMocks();
  http.get.mockResolvedValue([{ ConnectionID: 1, SchemaName: 'dbo', ProcedureName: 'CreatePass', AllowedProcedureID: 7 }]);
});
test('preview persists confirmed procedure calls instead of using rollback tests', async () => {
  const confirmWrite = vi.fn().mockResolvedValue(true);
  await runProjectProcedure({ ...args, confirmWrite });
  expect(confirmWrite).toHaveBeenCalledTimes(1);
  expect(http.post).toHaveBeenCalledWith('/project-sql-objects/3/allowed-procedures/7/execute', { inputs: args.parameters, confirmWrite: true });
});
test('declined or absent confirmation never executes', async () => {
  await expect(runProjectProcedure({ ...args, confirmWrite: vi.fn().mockResolvedValue(false) })).rejects.toThrow('Cancelled');
  await expect(runProjectProcedure(args)).rejects.toThrow('Cancelled');
  expect(http.post).not.toHaveBeenCalled();
});
test('testing environment and procedures outside the project allowlist are rejected', async () => {
  await expect(runProjectProcedure({ ...args, environment: 'testing' })).rejects.toThrow('only in Development');
  http.get.mockResolvedValue([]);
  await expect(runProjectProcedure({ ...args, confirmWrite: vi.fn().mockResolvedValue(true) })).rejects.toThrow('not allowed');
  expect(http.post).not.toHaveBeenCalled();
});
