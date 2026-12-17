import { describe, expect, test } from 'vitest';
import { splitUrl, joinUrl, withBlankRow, buildHeaders, buildBody, jsonProblem, toCurl, prettyJson, jsonTokens, formatBytes, statusTone } from './apiTesterModel';

const noAuth = { type: 'none' };
describe('API Tester helpers', () => {
  test('address and params stay in step', () => {
    const s = splitUrl('https://h/p?a=1&b=two%20words&flag#top');
    expect(s).toEqual({ base: 'https://h/p', hash: '#top', params: [{ enabled: true, key: 'a', value: '1' }, { enabled: true, key: 'b', value: 'two words' }, { enabled: true, key: 'flag', value: '' }] });
    expect(joinUrl(s.base, [...s.params.slice(0, 2), { enabled: false, key: 'off', value: 'x' }, { enabled: true, key: 'c&d', value: '=' }], s.hash)).toBe('https://h/p?a=1&b=two+words&c%26d=%3D#top');
    expect(withBlankRow([{ enabled: true, key: 'a', value: '' }])).toHaveLength(2);
    expect(withBlankRow([{ enabled: true, key: '', value: '' }, { enabled: true, key: '', value: '' }])).toHaveLength(1);
  });

  test('headers: typed ones win; auth and content type added', () => {
    const h = (o) => buildHeaders({ headers: [], auth: noAuth, bodyType: 'json', method: 'POST', ...o });
    expect(h({})).toEqual([{ key: 'Content-Type', value: 'application/json' }]);
    expect(h({ method: 'GET' })).toEqual([]);
    expect(h({ auth: { type: 'bearer', token: ' t1 ' } })[0]).toEqual({ key: 'Authorization', value: 'Bearer t1', secret: true });
    expect(h({ auth: { type: 'basic', user: 'ü', password: 'p' } })[0].value).toBe(`Basic ${btoa(unescape(encodeURIComponent('ü:p')))}`);
    expect(h({ auth: { type: 'apikey', keyName: 'X-API-Key', keyValue: 'k' } })[0]).toEqual({ key: 'X-API-Key', value: 'k', secret: true });
    expect(h({ headers: [{ enabled: true, key: 'content-type', value: 'text/csv' }, { enabled: false, key: 'X', value: '1' }] })).toEqual([{ key: 'content-type', value: 'text/csv' }]);
  });

  test('body, JSON check, cURL with masked secrets', () => {
    expect(buildBody({ method: 'POST', bodyType: 'form', formRows: [{ enabled: true, key: 'a b', value: '1&2' }, { enabled: false, key: 'x', value: 'y' }] })).toBe('a+b=1%262');
    expect(buildBody({ method: 'GET', bodyType: 'json', bodyText: '{}' })).toBeNull();
    expect(jsonProblem('{"a":')).toMatch(/JSON|Unexpected|end/i);
    expect(jsonProblem('')).toBeNull();
    const req = { method: 'POST', url: "https://h/it's", headers: [{ key: 'Authorization', value: 'Bearer abcdefghijkl', secret: true }, { key: 'Accept', value: 'a' }], body: '{"a":1}' };
    expect(toCurl(req)).toBe("curl -X POST 'https://h/it'\\''s' \\\n  -H 'Authorization: Bear••••kl' \\\n  -H 'Accept: a' \\\n  --data-raw '{\"a\":1}'");
    expect(toCurl(req, { showSecrets: true })).toContain('Bearer abcdefghijkl');
  });

  test('response display helpers', () => {
    expect(prettyJson('{"a":[1,true,null,"x"]}')).toBe('{\n  "a": [\n    1,\n    true,\n    null,\n    "x"\n  ]\n}');
    expect(prettyJson('<html>')).toBeNull();
    expect(jsonTokens('{"k": "v", "n": -1.5e3, "b": false}').filter(([k]) => k !== 'punct')).toEqual([['key', '"k"'], ['string', '"v"'], ['key', '"n"'], ['number', '-1.5e3'], ['key', '"b"'], ['literal', 'false']]);
    expect(jsonTokens('{"a":1}').map(([, t]) => t).join('')).toBe('{"a":1}');
    expect([formatBytes(512), formatBytes(2048), formatBytes(3 * 1024 * 1024)]).toEqual(['512 B', '2.0 KB', '3.00 MB']);
    expect([200, 302, 404, 500, 0].map(statusTone)).toEqual(['success', 'info', 'warning', 'danger', 'secondary']);
  });
});
