/**
 * Runs a Custom JavaScript step in the sandbox worker served by the Studio server
 * (/api/preview-sandbox/script-worker.js: no DOM, no sign-in, no network). The step's `app` calls are
 * relayed here and answered by the real script API of the preview screen (services/actions.js scriptApi).
 */
const WORKER_URL = '/api/preview-sandbox/script-worker.js';
/** A script that does nothing for this long (while not waiting for an app call) is stopped. */
export const SCRIPT_IDLE_LIMIT_MS = 10000;

export function runScriptInSandbox(code, app, { idleLimitMs = SCRIPT_IDLE_LIMIT_MS } = {}) {
  return new Promise((resolve, reject) => {
    let worker;
    try {
      worker = new Worker(WORKER_URL);
    } catch (error) {
      reject(new Error(`The script sandbox could not start: ${error.message}`));
      return;
    }
    let timer = null;
    let waiting = 0;
    const finish = (fn, value) => {
      clearTimeout(timer);
      worker.terminate();
      fn(value);
    };
    const arm = () => {
      clearTimeout(timer);
      if (waiting === 0)
        timer = setTimeout(() => finish(reject, new Error(`The script did not finish within ${Math.round(idleLimitMs / 1000)} seconds.`)), idleLimitMs);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      finish(reject, new Error(e.message || 'The script sandbox failed.'));
    };
    worker.onmessage = async (e) => {
      const m = e.data || {};
      if (m.type === 'done') finish(resolve);
      else if (m.type === 'error') finish(reject, new Error(m.message));
      else if (m.type === 'call') {
        waiting += 1;
        clearTimeout(timer);
        let reply;
        try {
          if (typeof app[m.method] !== 'function') throw new Error(`app.${m.method} is not available.`);
          const value = await app[m.method](...(m.args || []));
          reply = { type: 'result', id: m.id, ok: true, value: value === undefined ? undefined : JSON.parse(JSON.stringify(value)) };
        } catch (error) {
          reply = { type: 'result', id: m.id, ok: false, error: error && error.message ? error.message : String(error) };
        }
        waiting -= 1;
        worker.postMessage(reply);
        arm();
      }
    };
    worker.postMessage({ type: 'run', code: String(code || ''), params: app.params, event: JSON.parse(JSON.stringify(app.event || {})) });
    arm();
  });
}
