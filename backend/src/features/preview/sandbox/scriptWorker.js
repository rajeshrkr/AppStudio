'use strict';

/**
 * Sandbox for Custom JavaScript steps in the Studio browser preview (FR-WF-003). Runs in a Web Worker
 * (no page, no DOM, no Studio sign-in) served with a Content-Security-Policy that allows evaluating the
 * step's code here and blocks every network request (connect-src 'none'). The code reaches only the
 * documented `app` API; each call is relayed to the preview screen and answered with a copy of the result.
 */
const pending = new Map();
let sequence = 0;

const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const METHODS = ['get', 'set', 'getVar', 'setVar', 'getAppVar', 'setAppVar', 'callDataSource', 'navigate', 'back', 'showMessage', 'alert', 'confirm', 'log'];

function relay(method, args) {
  return new Promise((resolve, reject) => {
    sequence += 1;
    const id = sequence;
    pending.set(id, { resolve, reject });
    let payload;
    try {
      payload = copy(args);
    } catch {
      pending.delete(id);
      reject(new Error(`app.${method}: values must be plain data (text, numbers, lists, objects).`));
      return;
    }
    self.postMessage({ type: 'call', id, method, args: payload });
  });
}

// Nothing in the step's code may load scripts or reach the network (the CSP blocks it as well).
['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'indexedDB', 'caches'].forEach((name) => {
  try {
    Object.defineProperty(self, name, { value: undefined, configurable: false, writable: false });
  } catch {
    /* not defined in this browser */
  }
});

self.onmessage = async (e) => {
  const message = e.data || {};
  if (message.type === 'result') {
    const waiting = pending.get(message.id);
    if (!waiting) return;
    pending.delete(message.id);
    if (message.ok) waiting.resolve(message.value);
    else waiting.reject(new Error(message.error));
    return;
  }
  if (message.type !== 'run') return;
  const app = { params: Object.freeze(message.params || {}), event: Object.freeze(message.event || {}) };
  METHODS.forEach((name) => {
    app[name] = (...args) => relay(name, args);
  });
  Object.freeze(app);
  try {
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
    const run = new AsyncFunction('app', `"use strict";\n${message.code}`);
    await run(app);
    self.postMessage({ type: 'done' });
  } catch (error) {
    self.postMessage({ type: 'error', message: error && error.message ? String(error.message) : String(error) });
  }
};
