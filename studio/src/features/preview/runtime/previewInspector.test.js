import { describe, expect, test } from 'vitest';
import { maskInputs } from './previewDataSources';

describe('Step inspector', () => {
  test('masks password-like inputs and keeps the rest', () => {
    expect(maskInputs({ UserId: 'test', Password: 'Test@123', Pin: '', ApiToken: 'abc', Salary: 50000 })).toEqual({
      UserId: 'test',
      Password: '••••••',
      Pin: '',
      ApiToken: '••••••',
      Salary: 50000,
    });
  });
});

describe('Step trace names', () => {
  test('a procedure shows by name, without connection id and schema', async () => {
    const { dataSourceShortLabel, dataSourceLabel } = await import('./previewDataSources');
    const sp = { kind: 'gateway', operationId: '2:dbo.MobileCodeSample_Employee_Save_sp' };
    expect(dataSourceShortLabel(sp)).toBe('MobileCodeSample_Employee_Save_sp');
    expect(dataSourceLabel(sp)).toBe('operation 2:dbo.MobileCodeSample_Employee_Save_sp');
    expect(dataSourceShortLabel({ kind: 'gateway', operationId: 'workorders.list' })).toBe('workorders.list');
    expect(dataSourceShortLabel({ kind: 'rest', method: 'GET', path: '/orders' })).toBe('GET /orders');
  });
});
