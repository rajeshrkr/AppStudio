'use strict';

/**
 * Test helper: gives every component of a project an approved master component (as the Studio's component library
 * does), so older sample designs written before that rule still generate.
 */
const catalog = require('../src/catalog/componentCatalog.json');

const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));

function stamp(list) {
  (list || []).forEach((c) => {
    if (c.masterComponentId === undefined) c.masterComponentId = masters[c.type];
    stamp(c.children);
    Object.values(c.slots || {}).forEach(stamp);
  });
}

/** project input -> same input, components stamped, approvedComponents set. Works on later-added screens too. */
function withMasters(input) {
  const screens = input.screens || [];
  const proxy = new Proxy(screens, {
    get(target, prop) {
      target.forEach((s) => stamp(s.design && s.design.components));
      return Reflect.get(target, prop);
    },
  });
  return { ...input, screens: proxy, approvedComponents: input.approvedComponents || approved };
}

module.exports = { withMasters, masters, approved };
