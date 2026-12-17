'use strict';

const { validateGatewayBindings } = require('../src/validation/gatewayBindings');

const key = '1:dbo.MobileCodeSample_Approver_Login_sp';
const design = { dataSources: [{ kind: 'gateway', operationId: key, inputs: [], outputs: [] }] };
const validate = (projectProcedures, registry = []) => validateGatewayBindings(design, registry, {
  mode: 'export', pointerPrefix: '/screens/1', projectProcedures,
});

test('export recognizes project-allowed procedures without a legacy registration', () => {
  expect(validate([key])).toEqual({ errors: [], warnings: [] });
  expect(validate([key.toUpperCase()]).errors).toEqual([]);
});

test('a missing, revoked or other-connection procedure remains blocked', () => {
  for (const allowed of [[], ['2:dbo.MobileCodeSample_Approver_Login_sp'], ['1:dbo.Other_sp']]) {
    expect(validate(allowed).errors).toEqual([{
      field: '/screens/1/dataSources/0/operationId',
      message: expect.stringContaining('is not allowed for this project'),
    }]);
  }
});

test('legacy registration cannot bypass the project allowlist', () => {
  expect(validate([], [{ operationKey: key, environment: 'Development', allowedRoles: ['Anonymous'] }]).errors).toHaveLength(1);
});

test('legacy operations still require registration and Anonymous permission for export', () => {
  const legacy = { dataSources: [{ kind: 'gateway', operationId: 'approval.login' }] };
  expect(validateGatewayBindings(legacy, [], { mode: 'export' }).errors[0].message).toContain('is not registered');
  expect(validateGatewayBindings(legacy, [{ operationKey: 'approval.login', environment: 'Development', allowedRoles: [] }], { mode: 'export' }).errors[0].message).toContain('Anonymous');
});
