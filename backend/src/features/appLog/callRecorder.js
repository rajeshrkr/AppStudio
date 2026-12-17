'use strict';

/**
 * Records the request / response of an app call for App Monitor. The gateway calls `recordCall` once the call has
 * finished (success or error); the capture is attached to the request and written with the call's monitor entry
 * (shared/middleware/requestLogger.js -> shared/logging/fileMonitor.js). Never throws: capture must not break a call.
 */
const { buildCapture } = require('../../shared/logging/callCapture');
const captureSettings = require('./captureSettingsService');

async function recordCall(req, call) {
  try {
    const projectId = Number(call.projectId || req.monitorProjectId);
    if (!Number.isSafeInteger(projectId) || projectId < 1) return;
    const settings = await captureSettings.forCapture(projectId, req.correlationId);
    req.monitorCapture = buildCapture({ ...call, durationMs: call.durationMs ?? (call.startedAt ? Date.now() - call.startedAt : 0) }, settings);
  } catch (_) {
    /* the call's own answer matters more than its capture */
  }
}

module.exports = { recordCall };
