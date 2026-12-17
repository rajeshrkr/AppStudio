'use strict';
const {cleanup} = require('./fileMonitor');
const DAY_MS = 24 * 60 * 60 * 1000;
// File maintenance is deliberately quiet. A failed cleanup must not stop requests.
function startLogRetention() {
  try { cleanup(); } catch (_) { /* retry on next scheduled run */ }
  const timer = setInterval(() => {
    try { cleanup(); } catch (_) { /* retry on next scheduled run */ }
  }, DAY_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}
module.exports = {startLogRetention};
