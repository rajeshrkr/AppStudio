import { describe, expect, test } from 'vitest';
import { autoMatchInputs, createDataSource, pathSuggestions, previewValues, bindableTargets, newDataSourceId } from './dataSourceOps';

const design = {
  schemaVersion: '1.1',
  screen: { title: 'T', routeName: 't', parameters: [{ name: 'orderId', type: 'number' }] },
  variables: [{ id: 'var_customerName', type: 'string' }],
  dataSources: [],
  components: [
    { id: 'cmp_status01', type: 'Dropdown', name: 'statusFilter', props: {} },
    { id: 'cmp_grid0001', type: 'DataGrid', name: 'ordersGrid', props: {} },
    { id: 'cmp_open0001', type: 'DisplayField', name: 'openCount', props: {} },
  ],
};
const params = [
  { name: 'Status', direction: 'in' },
  { name: 'OrderID', direction: 'in' },
  { name: 'CustomerName', direction: 'in' },
  { name: 'Unmatched', direction: 'in' },
  { name: 'Total', direction: 'out' },
];

describe('data source helpers', () => {
  test('new data sources get unique bnd_ ids and the right shape', () => {
    expect(newDataSourceId(design)).toMatch(/^bnd_[a-z0-9]{8}$/);
    expect(createDataSource(design, 'gateway')).toMatchObject({ kind: 'gateway', operationId: '', inputs: [], outputs: [], loadOn: 'screenLoad' });
    expect(createDataSource(design, 'rest')).toMatchObject({ kind: 'rest', method: 'GET', path: '/' });
  });

  test('parameters match screen parameters, components (with Filter suffix) and variables by name; manual mappings win', () => {
    const inputs = autoMatchInputs(params, design, [{ param: 'OrderID', from: 42 }]);
    expect(inputs).toEqual([
      { param: 'Status', from: { type: 'component', id: 'cmp_status01', property: 'value' } },
      { param: 'OrderID', from: 42 },
      { param: 'CustomerName', from: { type: 'variable', id: 'var_customerName' } },
    ]);
    expect(autoMatchInputs(params, design).find((i) => i.param === 'OrderID').from).toEqual({ type: 'screenParam', name: 'orderId' });
  });

  test('only components that can show data are offered as targets', () => {
    expect(bindableTargets(design).map((t) => t.name)).toEqual(['statusFilter', 'ordersGrid', 'openCount']);
  });

  test('path suggestions come from the stored field list', () => {
    const rs = { fields: [{ name: 'OrderNo' }, { name: 'Summary', isJson: true, jsonPaths: ['$.totals.open'] }] };
    expect(pathSuggestions(rs)).toEqual(['$', '$[0].OrderNo', '$[0].Summary']);
    expect(pathSuggestions(rs, 'Summary')).toEqual(['$', '$.totals.open']);
  });

  test('preview values use the same mapping as generated apps (result sets and JSON columns)', () => {
    const ds = {
      kind: 'gateway',
      outputs: [
        { resultSet: 0, path: '$', target: { component: 'cmp_grid0001', property: 'rows' } },
        { resultSet: 1, jsonColumn: 'Summary', path: '$.totals.open', target: { component: 'cmp_open0001', property: 'value' } },
      ],
    };
    const response = { resultSets: [{ rows: [{ OrderNo: 'WO-1' }] }, { rows: [{ Summary: '{"totals":{"open":5}}' }] }] };
    expect(previewValues(ds, response)).toEqual({ cmp_grid0001: { rows: [{ OrderNo: 'WO-1' }] }, cmp_open0001: { value: 5 } });
  });
});
