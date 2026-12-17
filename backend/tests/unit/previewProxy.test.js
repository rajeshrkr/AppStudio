'use strict';

const { hostAllowed, buildTargetUrl, checkRestCall } = require('../../src/features/preview/restProxy');

describe('Preview REST proxy rules (FR-PRV-001/002)', () => {
  const allowed = ['localhost', '192.168.1.10:4100'];

  test('targets stay under the project base URL', () => {
    expect(buildTargetUrl('http://localhost:4100', '/work-orders', { status: 'Open', empty: '' }).href).toBe('http://localhost:4100/work-orders?status=Open');
    expect(buildTargetUrl('http://localhost:4100/api/', '/orders/7').href).toBe('http://localhost:4100/api/orders/7');
    ['work-orders', '//evil.example/x', '/a/../../etc', '/x\\y', 'http://evil.example/'].forEach((p) =>
      expect(() => buildTargetUrl('http://localhost:4100', p)).toThrow(/relative to the project API base URL/),
    );
    expect(() => buildTargetUrl(null, '/x')).toThrow(/no API base URL/);
  });

  test('only allowed hosts (and ports) are reachable', () => {
    expect(hostAllowed(new URL('http://localhost:9999/x'), allowed)).toBe(true);
    expect(hostAllowed(new URL('http://192.168.1.10:4100/x'), allowed)).toBe(true);
    expect(hostAllowed(new URL('http://192.168.1.10:8080/x'), allowed)).toBe(false);
    expect(hostAllowed(new URL('http://169.254.169.254/latest'), allowed)).toBe(false);
    expect(() => checkRestCall({ baseUrl: 'http://10.0.0.5', method: 'GET', path: '/x' }, allowed)).toThrow(/may not call 10\.0\.0\.5/);
  });

  test('writes need a confirmation every time (CLR-003)', () => {
    expect(() => checkRestCall({ baseUrl: 'http://localhost:4100', method: 'POST', path: '/work-orders' }, allowed)).toThrow(/Confirm it/);
    expect(checkRestCall({ baseUrl: 'http://localhost:4100', method: 'POST', path: '/work-orders', confirmWrite: true }, allowed).write).toBe(true);
    expect(checkRestCall({ baseUrl: 'http://localhost:4100', method: 'GET', path: '/work-orders' }, allowed).write).toBe(false);
    expect(() => checkRestCall({ baseUrl: 'http://localhost:4100', method: 'TRACE', path: '/' }, allowed)).toThrow(/Method must be/);
  });
});
