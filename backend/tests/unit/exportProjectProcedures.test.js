'use strict';

jest.mock('../../src/shared/db/procedureClient', () => ({
  executeProcedure: jest.fn(), executeProcedureSingle: jest.fn(),
  param: { int: (name, value) => ({ name, value }) },
}));
jest.mock('../../src/features/gateway/registryService', () => ({ registryForOperationKeys: jest.fn().mockResolvedValue([]) }));
jest.mock('../../src/features/components/componentPolicy', () => ({ publishedComponents: jest.fn().mockResolvedValue([]) }));
jest.mock('../../src/shared/config', () => ({ config: { gateway: { publicBaseUrls: {} } } }));

const { executeProcedure, executeProcedureSingle } = require('../../src/shared/db/procedureClient');
const { registryForOperationKeys } = require('../../src/features/gateway/registryService');
const { getProjectDesignData } = require('../../src/features/designs/designService');

beforeEach(() => jest.clearAllMocks());

test('export loads the current project allowlist and looks up only legacy keys in the registry', async () => {
  const ctx = { correlationId: 'export-test' };
  executeProcedure.mockImplementation(async (name) => {
    if (name === 'MobileCode_Project_GetExportDatasp') return { recordsets: [
      [{ ProjectID: 7, ProjectName: 'Approval' }],
      [{ ScreenID: 1, DesignJson: JSON.stringify({ dataSources: [
        { kind: 'gateway', operationId: '1:dbo.Approver_Login_sp' },
        { kind: 'gateway', operationId: 'legacy.list' },
      ] }) }],
    ] };
    if (name === 'MobileCode_ProjectAllowedProcedure_List_sp') return { recordsets: [[
      { ConnectionID: 1, SchemaName: 'dbo', ProcedureName: 'Approver_Login_sp' },
    ]] };
    if (name === 'MobileCode_ProjectPlugin_List_sp') return { recordsets: [[{ PluginKey: 'imagePicker', IsEnabled: true, SettingsJson: null }, { PluginKey: 'retired', IsEnabled: true, SettingsJson: null }]] };
    throw new Error(`Unexpected procedure: ${name}`);
  });
  executeProcedureSingle.mockResolvedValue(null);
  const result = await getProjectDesignData(7, ctx);
  // Plugins turned on (Data > Plugins); keys no longer in the catalogue are dropped.
  expect(result.plugins).toEqual([{ key: 'imagePicker', settings: {} }]);
  expect(result.gateway.projectProcedures).toEqual(['1:dbo.Approver_Login_sp']);
  expect(registryForOperationKeys).toHaveBeenCalledWith(['legacy.list'], ctx);
  expect(executeProcedure).toHaveBeenCalledWith('MobileCode_ProjectAllowedProcedure_List_sp', [{ name: 'ProjectID', value: 7 }], ctx);
});
