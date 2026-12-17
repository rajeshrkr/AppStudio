'use strict';

jest.mock('../../src/shared/db/pool', () => {
  const request = { input: jest.fn(), execute: jest.fn().mockResolvedValue({ recordsets: [] }) };
  return {
    sql: { MAX: 65535, NVarChar: jest.fn((length) => ({ length })) },
    getPool: jest.fn().mockResolvedValue({ request: () => request }),
    request,
  };
});

const { executeProcedure, param } = require('../../src/shared/db/procedureClient');
const { sql, request } = require('../../src/shared/db/pool');

test.each([[-1, 65535], [undefined, 65535], [240, 240]])(
  'maps NVARCHAR length %s to the SQL client length %s',
  async (length, expected) => {
    jest.clearAllMocks();
    await executeProcedure('MobileCode_ProjectPermission_Save_sp', [
      param.nvarchar('SettingsJson', '{"appTheme":{}}', length),
    ]);
    expect(sql.NVarChar).toHaveBeenCalledWith(expected);
    expect(request.input).toHaveBeenCalledWith('SettingsJson', { length: expected }, '{"appTheme":{}}');
    expect(request.execute).toHaveBeenCalledWith('MobileCode_ProjectPermission_Save_sp');
  },
);
