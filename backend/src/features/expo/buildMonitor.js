'use strict';

/**
 * Follows every running Expo build (read from the database, so it carries on after a Studio restart).
 * Every EXPO_MONITOR_SECONDS (default 15) it asks Expo for each build's status and, while it builds, reads the
 * build log for the current step and its last lines. Step changes are written to View Logs; a finished build
 * stores the APK link; an error, a cancel or no answer for EXPO_BUILD_MAX_HOURS (default 4) closes the attempt.
 */
const { logger } = require('../../shared/logging/logger');
const store = require('./buildStore');
const { getBuild, buildPageUrl, fetchLogText } = require('./expoApi');
const { readSettings } = require('./expoSettings');
const { mapStatus, readBuildLog, queueText, phaseName } = require('./buildProgress');
const { isPreparing } = require('./buildRunner');

const CTX = { correlationId: 'expo-build-monitor' };
const PREPARE_STALE_MS = 30 * 60 * 1000;
const maxAgeMs = () => (Number(process.env.EXPO_BUILD_MAX_HOURS) || 4) * 3600 * 1000;

/** Checks one build; returns what it did ('updated' | 'finished' | 'failed' | 'skipped'). */
async function checkBuild(row, token, now = Date.now()) {
  const attemptId = row.AttemptID;
  const log = (step, level, message) => store.addLog(attemptId, step, level, message, CTX).catch(() => undefined);
  const close = async (status, succeeded, message, fields = {}) => {
    await store.updateExpoBuild(attemptId, { status, clearQueue: true, ...(succeeded ? {} : { errorMessage: message }), ...fields }, CTX);
    await store.finishAttempt(row.BuildRequestID, attemptId, succeeded, succeeded ? null : message, CTX);
    await log('EAS', succeeded ? 'SUCCESS' : status === 'Cancelled' ? 'WARN' : 'ERROR', message);
    return succeeded ? 'finished' : 'failed';
  };

  // Still preparing (export / link / upload) and no build on Expo yet.
  if (!row.EasBuildID) {
    if (isPreparing(attemptId)) return 'skipped';
    if (now - new Date(row.UpdatedAt).getTime() < PREPARE_STALE_MS) return 'skipped';
    return close('Failed', false, 'The Studio server stopped while preparing this build. Start the build again.', { phase: 'Stopped while preparing' });
  }

  const build = await getBuild(token, row.EasBuildID);
  if (!build) return close('Failed', false, `Expo has no build ${row.EasBuildID}.`, { phase: 'Build not found on Expo' });
  const state = mapStatus(build.status);
  const fields = { easStatus: build.status, logsUrl: buildPageUrl(build) };

  if (state.status === 'Queued') {
    const text = queueText(build.queuePosition, build.estimatedWaitTimeLeftSeconds);
    if (row.Status !== 'Queued') await log('QUEUE', 'INFO', 'Waiting in the Expo build queue');
    await store.updateExpoBuild(attemptId, { ...fields, status: 'Queued', phase: text, queuePosition: build.queuePosition, waitSeconds: build.estimatedWaitTimeLeftSeconds }, CTX);
  } else if (!state.terminal) {
    const logText = await fetchLogText(build.logFiles?.[0]);
    const progress = readBuildLog(logText);
    const phase = build.status === 'PENDING_CANCEL' ? 'Cancelling' : progress.phaseName || 'Build started on Expo';
    if (phase !== row.Phase) await log('BUILD', 'INFO', phase);
    await store.updateExpoBuild(attemptId, { ...fields, status: 'Building', clearQueue: true, phase, logTail: progress.lines.length ? progress.lines.join('\n') : null }, CTX);
  }

  if (state.terminal) {
    if (state.succeeded) {
      const apk = build.artifacts?.buildUrl;
      if (!apk) return close('Failed', false, 'Expo finished the build but gave no APK link.', fields);
      return close('Completed', true, `APK ready (Expo build ${build.id})`, { ...fields, phase: 'APK ready', artifactUrl: apk });
    }
    if (state.status === 'Cancelled') return close('Cancelled', false, 'Build cancelled.', { ...fields, phase: 'Cancelled' });
    // Failed: Expo's reason, the step that failed and the last log lines.
    const progress = readBuildLog(await fetchLogText(build.logFiles?.[0]));
    const reason = [build.error?.message || 'The build failed on Expo.', progress.failedPhase ? `Failed step: ${phaseName(progress.failedPhase)}.` : '', build.error?.docsUrl ? `Help: ${build.error.docsUrl}` : '']
      .filter(Boolean)
      .join(' ');
    return close('Failed', false, reason, { ...fields, phase: progress.failedPhase ? `Failed: ${phaseName(progress.failedPhase)}` : 'Failed', errorMessage: reason, logTail: progress.lines.join('\n') || null });
  }

  if (now - new Date(row.StartedDate).getTime() > maxAgeMs()) {
    return close('Failed', false, `No result from Expo after ${maxAgeMs() / 3600000} hours. Open the Expo build page to check it.`, fields);
  }
  return 'updated';
}

// Last check failure per attempt: written to View Logs once (not every round), so the reason is visible in the Studio.
const lastFailure = new Map();

/** One round over all running builds (onlyRequestId: just that build request, for "Refresh"). */
async function tick({ onlyRequestId = null, throwErrors = false } = {}) {
  const rows = (await store.listActiveExpoBuilds(CTX)).filter((r) => !onlyRequestId || Number(r.BuildRequestID) === Number(onlyRequestId));
  if (!rows.length) return [];
  const settings = rows.some((r) => r.EasBuildID) ? await readSettings(CTX) : null;
  const results = [];
  for (const row of rows) {
    try {
      if (row.EasBuildID && !settings) throw new Error('Expo settings are missing.');
      results.push(await checkBuild(row, settings?.token));
      lastFailure.delete(row.AttemptID);
    } catch (e) {
      // Expo not reachable for a moment: keep the build and try again next round.
      logger.warn({ module: 'expo', action: 'monitor', attemptId: row.AttemptID, err: e.message }, 'Expo build check failed');
      if (lastFailure.get(row.AttemptID) !== e.message) {
        lastFailure.set(row.AttemptID, e.message);
        await store.addLog(row.AttemptID, 'MONITOR', 'WARN', `Could not get the build status from Expo (tried again every ${monitorSeconds()} s): ${String(e.message).slice(0, 400)}`, CTX).catch(() => undefined);
      }
      if (throwErrors) throw Object.assign(new Error(`Could not get the build status from Expo: ${e.message}`), { statusCode: 502, code: 'EXPO_STATUS_FAILED' });
      results.push('error');
    }
  }
  return results;
}

let timer = null;
let first = null;
let running = false;
const monitorSeconds = () => Math.max(5, Number(process.env.EXPO_MONITOR_SECONDS) || 15);

async function round() {
  if (running) return;
  running = true;
  try {
    await tick();
  } catch (e) {
    logger.warn({ module: 'expo', action: 'monitor', err: e.message }, 'Expo build monitor round failed');
  } finally {
    running = false;
  }
}

function startBuildMonitor() {
  if (timer || process.env.EXPO_MONITOR_DISABLED === '1') return () => undefined;
  timer = setInterval(round, monitorSeconds() * 1000);
  timer.unref();
  // Builds that finished on Expo while the Studio was off are recorded right after start, not a round later.
  first = setTimeout(round, 3000);
  first.unref();
  return () => {
    clearInterval(timer);
    clearTimeout(first);
    timer = null;
  };
}

/**
 * "Refresh" on the build monitor: asks Expo now for the running build of one request and records the result.
 * Throws (502, EXPO_STATUS_FAILED) with the reason when Expo cannot be asked. Access is checked by the caller.
 */
async function checkRequestNow(buildRequestId) {
  return tick({ onlyRequestId: buildRequestId, throwErrors: true });
}

module.exports = { startBuildMonitor, tick, checkBuild, checkRequestNow };
