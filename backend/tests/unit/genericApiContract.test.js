'use strict';

const { DEFAULT_CONTRACT, normalizeContract, buildRequest, normalizeResponse, readPath } = require('../../src/features/genericApi/genericApiContract');

describe('Generic API contract: request', () => {
  test('defaults: POST { procedureName: "dbo.Name", parameters: { Name: value } }', () => {
    const c = normalizeContract({});
    expect(c).toMatchObject({ method: 'POST', procedureField: 'procedureName', parametersStyle: 'object', parameterPrefix: '' });
    expect(buildRequest(c, { schema: 'dbo', procedure: 'Cert_Get_sp', parameters: { CertID: 5, '@ApproverCode': 'M01625' } })).toEqual({
      procedureName: 'dbo.Cert_Get_sp',
      parameters: { CertID: 5, ApproverCode: 'M01625' },
    });
  });

  test('list style with @ names, name only, fixed fields', () => {
    const c = normalizeContract({
      procedureField: 'spName',
      includeSchema: false,
      parametersField: 'params',
      parametersStyle: 'array',
      arrayNameField: 'paramName',
      arrayValueField: 'paramValue',
      parameterPrefix: '@',
      extraFields: { appCode: 'MOBILE', company: 1 },
    });
    expect(buildRequest(c, { schema: 'dbo', procedure: 'Cert_Get_sp', parameters: { CertID: 5, Remarks: null } })).toEqual({
      appCode: 'MOBILE',
      company: 1,
      spName: 'Cert_Get_sp',
      params: [
        { paramName: '@CertID', paramValue: 5 },
        { paramName: '@Remarks', paramValue: null },
      ],
    });
  });

  test('bad settings are refused with a readable message', () => {
    expect(() => normalizeContract({ method: 'GET' })).toThrow('POST or PUT');
    expect(() => normalizeContract({ procedureField: 'proc name' })).toThrow('JSON field name');
    expect(() => normalizeContract({ procedureField: 'x', parametersField: 'x' })).toThrow('must differ');
    expect(() => normalizeContract({ response: { resultSetsPath: 'data.items' } })).toThrow('path like');
    expect(() => normalizeContract({ extraFields: { procedureName: 'x' } })).toThrow('not a valid or free');
    expect(() => normalizeContract({ extraFields: { token: { a: 1 } } })).toThrow('short text');
  });
});

describe('Generic API contract: response', () => {
  const c = normalizeContract({});
  const ok = (data, statusCode = 200) => normalizeResponse(c, { statusCode, data });

  test('default shape: result sets, return value, output parameters, message', () => {
    const r = ok({ resultSets: [[{ MsgCode: 0, MsgDesc: 'Saved' }], [{ A: 1 }, { A: 2 }]], returnValue: 0, outputParameters: { '@NewID': 9 }, message: 'OK' });
    expect(r.resultSets).toHaveLength(2);
    expect(r.resultSets[0]).toMatchObject({ index: 0, columns: ['MsgCode', 'MsgDesc'], rowCount: 1 });
    expect(r.resultSets[1].rows).toEqual([{ A: 1 }, { A: 2 }]);
    expect(r).toMatchObject({ returnValue: 0, outputParameters: { NewID: 9 }, message: 'OK' });
  });

  test('other common shapes: { Table, Table1 }, one flat row list, a list of { rows }', () => {
    const tables = normalizeResponse(normalizeContract({ response: { resultSetsPath: '$.data' } }), { statusCode: 200, data: { data: { Table: [{ X: 1 }], Table1: [{ Y: 2 }] } } });
    expect(tables.resultSets.map((s) => s.rows)).toEqual([[{ X: 1 }], [{ Y: 2 }]]);
    const flat = normalizeResponse(normalizeContract({ response: { resultSetsPath: '$.result' } }), { statusCode: 200, data: { result: [{ X: 1 }, { X: 2 }] } });
    expect(flat.resultSets).toHaveLength(1);
    expect(flat.resultSets[0].rowCount).toBe(2);
    expect(ok({ resultSets: [{ rows: [{ Z: 1 }] }] }).resultSets[0].rows).toEqual([{ Z: 1 }]);
    const whole = normalizeResponse(normalizeContract({ response: { resultSetsPath: '$' } }), { statusCode: 200, data: [{ Q: 1 }] });
    expect(whole.resultSets[0].rows).toEqual([{ Q: 1 }]);
  });

  test('failures: HTTP error or success flag false give the API message', () => {
    expect(() => ok({ message: 'Invalid procedure' }, 400)).toThrow('Invalid procedure');
    expect(() => ok({}, 503)).toThrow('HTTP 503');
    const flagged = normalizeContract({ response: { successPath: '$.success', successValue: 'true', messagePath: '$.error.text' } });
    expect(() => normalizeResponse(flagged, { statusCode: 200, data: { success: false, error: { text: 'Not permitted' } } })).toThrow('Not permitted');
    expect(normalizeResponse(flagged, { statusCode: 200, data: { success: true, resultSets: [] } }).resultSets).toEqual([]);
  });

  test('row limit and paths', () => {
    const many = ok({ resultSets: [Array.from({ length: 1500 }, (_, i) => ({ i }))] });
    expect(many.resultSets[0]).toMatchObject({ rowCount: 1000, truncated: true });
    expect(readPath({ a: { b: [{ c: 3 }] } }, '$.a.b[0].c')).toBe(3);
    expect(readPath({}, '$.x.y')).toBeUndefined();
    expect(DEFAULT_CONTRACT.response.resultSetsPath).toBe('$.resultSets');
  });

  test('{ Recordset1, Recordset2 } (company API) is found without setting a path; an empty mapping is explained', () => {
    const r = ok({ Recordset1: [{ MsgCode: 0, MsgDesc: 'Welcome, MUTHUSAMY P.', ApproverCode: 'M01625' }], Recordset2: [{ A: 1 }, { A: 2 }] });
    expect(r.resultSets.map((x) => x.rowCount)).toEqual([1, 2]);
    expect(r.resultSets[0].rows[0]).toMatchObject({ MsgCode: 0, ApproverCode: 'M01625' });
    expect(r.mappingNote).toBeNull();
    expect(ok({ Recordset10: [{ X: 10 }], Recordset2: [{ X: 2 }] }).resultSets.map((x) => x.rows[0].X)).toEqual([2, 10]);
    expect(ok({ recordsets: [[{ Y: 1 }]] }).resultSets[0].rows).toEqual([{ Y: 1 }]);
    const path = normalizeResponse(normalizeContract({ response: { resultSetsPath: '$.Recordset1' } }), { statusCode: 200, data: { Recordset1: [{ Z: 1 }] } });
    expect(path.resultSets[0].rows).toEqual([{ Z: 1 }]);
    const empty = ok({ message: 'User not found' });
    expect(empty.resultSets).toEqual([]);
    expect(empty.message).toBe('User not found');
    expect(empty.mappingNote).toMatch(/No result sets were found at \$\.resultSets\. The reply has fields: message/);
  });
});
