'use strict';

const { parametersFromCatalog, coerceParameters } = require('../../src/features/gateway/parameterRules');
const { inferResultSets, checkResultSets } = require('../../src/features/gateway/schemaInference');
const { decideExecution } = require('../../src/features/gateway/gatewayPolicy');

const catalog = [
  { COLUMN_NAME: '@RETURN_VALUE', TYPE_NAME: 'int', COLUMN_TYPE: 5, ORDINAL_POSITION: 0, NULLABLE: 0 },
  { COLUMN_NAME: '@Status', TYPE_NAME: 'nvarchar', PRECISION: 20, COLUMN_TYPE: 1, ORDINAL_POSITION: 2, NULLABLE: 1 },
  { COLUMN_NAME: '@OrderID', TYPE_NAME: 'int', PRECISION: 10, COLUMN_TYPE: 1, ORDINAL_POSITION: 1, NULLABLE: 1 },
  { COLUMN_NAME: '@Total', TYPE_NAME: 'decimal', PRECISION: 12, SCALE: 2, COLUMN_TYPE: 2, ORDINAL_POSITION: 3, NULLABLE: 1 },
  { COLUMN_NAME: '@Note', TYPE_NAME: 'nvarchar', PRECISION: 1073741823, COLUMN_TYPE: 1, ORDINAL_POSITION: 4, NULLABLE: 1 },
  { COLUMN_NAME: '@Due', TYPE_NAME: 'date', COLUMN_TYPE: 1, ORDINAL_POSITION: 5, NULLABLE: 1 },
  { COLUMN_NAME: '@Flag', TYPE_NAME: 'bit', COLUMN_TYPE: 1, ORDINAL_POSITION: 6, NULLABLE: 1 },
  { COLUMN_NAME: '@Done', TYPE_NAME: 'int', COLUMN_TYPE: 4, ORDINAL_POSITION: 7, NULLABLE: 1 },
];

describe('parametersFromCatalog (sp_sproc_columns)', () => {
  const defs = parametersFromCatalog(catalog);
  test('skips the return value, keeps ordinal order, strips @', () => {
    expect(defs.map((d) => d.name)).toEqual(['OrderID', 'Status', 'Total', 'Note', 'Due', 'Flag', 'Done']);
  });
  test('reads lengths, precision and direction', () => {
    expect(defs.find((d) => d.name === 'Status')).toMatchObject({ sqlType: 'nvarchar', maxLength: 20, direction: 'in' });
    expect(defs.find((d) => d.name === 'Note').maxLength).toBeNull(); // nvarchar(max)
    expect(defs.find((d) => d.name === 'Total')).toMatchObject({ precision: 12, scale: 2, direction: 'inout' });
    expect(defs.find((d) => d.name === 'Done').direction).toBe('out');
  });
});

describe('coerceParameters', () => {
  const defs = parametersFromCatalog(catalog);
  test('converts values to their SQL types and adds output parameters', () => {
    const out = coerceParameters(defs, { OrderID: '1003', Status: 'Open', Flag: 'true', Due: '2026-10-23', Total: '12.5' });
    const byName = Object.fromEntries(out.map((p) => [p.name, p.value]));
    expect(byName).toMatchObject({ OrderID: 1003, Status: 'Open', Flag: true, Total: 12.5, Done: null });
    expect(byName.Due).toBeInstanceOf(Date);
  });
  test('names are matched case-insensitively, with or without @', () => {
    expect(coerceParameters(defs, { '@orderid': 5 }).find((p) => p.name === 'OrderID').value).toBe(5);
  });
  test('empty values become NULL', () => {
    expect(coerceParameters(defs, { Status: '' }).find((p) => p.name === 'Status').value).toBeNull();
  });
  test('reports every problem with a pointer', () => {
    let err;
    try {
      coerceParameters(defs, { Nope: 1, OrderID: 'abc', Status: 'x'.repeat(21), Done: 1, Due: 'not a date' });
    } catch (e) {
      err = e;
    }
    expect(err.statusCode).toBe(400);
    const fields = err.details.map((d) => d.field).sort();
    expect(fields).toEqual(['/parameters/Done', '/parameters/Due', '/parameters/Nope', '/parameters/OrderID', '/parameters/Status']);
  });
  test('integer ranges are enforced', () => {
    expect(() => coerceParameters([{ name: 'X', sqlType: 'tinyint', direction: 'in' }], { X: 300 })).toThrow(/not valid/);
  });
});

describe('schema inference (FR-BND-004)', () => {
  const sets = inferResultSets([
    {
      columns: [
        { name: 'OrderID', type: 'int' },
        { name: 'Meta', type: 'nvarchar' },
      ],
      rows: [
        { OrderID: 1, Meta: '{"a":{"b":1},"items":[{"name":"x"}]}' },
        { OrderID: 2, Meta: null },
      ],
    },
    { columns: [{ name: 'Text', type: 'nvarchar' }], rows: [{ Text: '{not json' }] },
  ]);
  test('detects JSON text columns and lists their paths', () => {
    expect(sets[0].fields[1]).toEqual({ name: 'Meta', type: 'nvarchar', isJson: true, jsonPaths: ['$.a.b', '$.items', '$.items[0].name'] });
    expect(sets[0].fields[0].isJson).toBe(false);
  });
  test('text that only looks like JSON is not JSON', () => {
    expect(sets[1].fields[0].isJson).toBe(false);
  });
  test('manual field lists are checked', () => {
    expect(checkResultSets([{ fields: [{ name: 'A' }, { name: 'a' }] }])[0].message).toMatch(/twice/);
    expect(checkResultSets([{ fields: [{ name: 'A', isJson: true, jsonPaths: ['totals.open'] }] }])[0].field).toBe('/resultSets/0/fields/0/jsonPaths');
    expect(checkResultSets([{ fields: [{ name: 'A', isJson: true, jsonPaths: ['$.totals.open'] }] }])).toEqual([]);
  });
});

describe('gateway policy', () => {
  const op = (o) => ({ accessType: 'Read', riskLevel: 'Unclassified', allowedRoles: 'Developer,Administrator', ...o });
  const dev = { role: 'Developer' };
  test('unregistered operations are rejected (AC-BND-002)', () => {
    expect(decideExecution({ operation: null, environment: 'development', caller: dev })).toMatchObject({ allowed: false, status: 404 });
  });
  test('roles: signed-in role must be allowed; no token means Anonymous', () => {
    expect(decideExecution({ operation: op(), environment: 'development', caller: dev })).toEqual({ allowed: true, readOnly: true });
    expect(decideExecution({ operation: op({ allowedRoles: 'Administrator' }), environment: 'development', caller: dev })).toMatchObject({ status: 403 });
    expect(decideExecution({ operation: op(), environment: 'development', caller: null })).toMatchObject({ status: 401 });
    expect(decideExecution({ operation: op({ allowedRoles: 'Anonymous' }), environment: 'testing', caller: null })).toEqual({ allowed: true, readOnly: true });
  });
  test('writes need Low risk (CLR-003) and Studio users must confirm each time (FR-PRV-002)', () => {
    const write = (risk) => op({ accessType: 'Write', riskLevel: risk });
    ['Medium', 'High', 'Unclassified'].forEach((r) =>
      expect(decideExecution({ operation: write(r), environment: 'development', caller: dev, confirmWrite: true })).toMatchObject({ status: 403 }),
    );
    expect(decideExecution({ operation: write('Low'), environment: 'development', caller: dev })).toMatchObject({ status: 409, code: 'CONFIRMATION_REQUIRED' });
    expect(decideExecution({ operation: write('Low'), environment: 'development', caller: dev, confirmWrite: true })).toEqual({
      allowed: true,
      readOnly: false,
    });
  });
  test('unknown environment is rejected', () => {
    expect(decideExecution({ operation: op(), environment: 'production', caller: dev })).toMatchObject({ status: 404 });
  });
});
