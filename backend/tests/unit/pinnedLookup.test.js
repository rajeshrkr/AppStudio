'use strict';

/** A host NAME in the Generic API / REST endpoint URL (not an IP) connects to the checked address on Node 20+. */
const http = require('node:http');
const { pinnedLookup } = require('../../src/shared/utils/pinnedLookup');

test('a host name pinned to the checked address connects (was ERR_INVALID_IP_ADDRESS)', async () => {
  const server = http.createServer((q, r) => r.end('{"ok":1}'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const status = await new Promise((resolve, reject) => {
    const rq = http.request(`http://unify.example.test:${port}/api/execute`, { method: 'POST', agent: false, lookup: pinnedLookup('127.0.0.1', 4) }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    rq.on('error', reject);
    rq.end('{}');
  });
  await new Promise((r) => server.close(r));
  expect(status).toBe(200);
});

test('answers both lookup styles', () => {
  const lookup = pinnedLookup('10.1.2.3', 4);
  lookup('h', { all: true }, (e, list) => expect(list).toEqual([{ address: '10.1.2.3', family: 4 }]));
  lookup('h', {}, (e, address, family) => expect([address, family]).toEqual(['10.1.2.3', 4]));
  lookup('h', (e, address) => expect(address).toBe('10.1.2.3'));
});
