'use strict';

/**
 * DNS lookup for http(s).request that always answers with the address already checked (no second DNS query, so the
 * host cannot switch to a private address between the check and the connection).
 * Node.js asks with { all: true } when it tries several addresses (autoSelectFamily, default since Node 20) and then
 * expects a list; otherwise a single address. Answering a single address to an { all: true } call fails with
 * ERR_INVALID_IP_ADDRESS.
 */
function pinnedLookup(address, family) {
  const fam = Number(family) === 6 ? 6 : 4;
  return (_hostname, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const all = options && typeof options === 'object' && options.all;
    if (all) cb(null, [{ address, family: fam }]);
    else cb(null, address, fam);
  };
}

module.exports = { pinnedLookup };
