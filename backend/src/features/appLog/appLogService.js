'use strict';
/**
 * App log: installed apps send the errors that never reached this server (no network, server down, time-outs,
 * crashes, screens that could not be drawn). Calls that do reach the server are already logged by requestLogger,
 * in Direct SP and Generic API mode alike, so App Monitor shows both together.
 *
 * An upload is accepted only for a real project: it exists, is not deleted, is not Inactive, and (when both are known)
 * the app's Android package is the project's. Entries are written to the same App Monitor store, under that project.
 * Nothing the user typed, no parameter values and no tokens are accepted (see the schema in appLogRoutes.js).
 */
const { executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { AppError } = require('../../shared/errors/AppError');
const { append } = require('../../shared/logging/fileMonitor');
const { sessionFromRequest } = require('../appSession/appSessionService');

const CHECK_TTL_MS = 60_000;
const checks = new Map(); // projectId -> { at, row }
const seen = new Map(); // projectId -> Map(entryId -> time): an entry sent twice (retry) is written once
const SEEN_TTL_MS = 6 * 3600_000;
const SEEN_MAX = 5000;

/** Project row for the check (cached for a minute, so a burst of uploads costs one database call). */
async function projectRow(req, projectId) {
  const hit = checks.get(projectId);
  if (hit && Date.now() - hit.at < CHECK_TTL_MS) return hit.row;
  const row = await executeProcedureSingle('MobileCode_AppLog_CheckProject_sp', [param.int('ProjectID', projectId)], dbContext(req));
  checks.set(projectId, { at: Date.now(), row: row || null });
  if (checks.size > 2000) checks.delete(checks.keys().next().value);
  return row || null;
}

/** Throws unless this project may log. */
async function checkProject(req, projectId, packageName) {
  const row = await projectRow(req, projectId);
  if (!row) throw new AppError(404, 'APP_LOG_PROJECT_UNKNOWN', 'Unknown project.');
  if (row.Status === 'Inactive') throw new AppError(403, 'APP_LOG_PROJECT_INACTIVE', 'This project is inactive.');
  const expected = String(row.AndroidPackage || '').trim().toLowerCase();
  const sent = String(packageName || '').trim().toLowerCase();
  if (expected && sent && expected !== sent) throw new AppError(403, 'APP_LOG_PACKAGE_MISMATCH', 'This app does not belong to the project.');
}

function firstTime(projectId, id) {
  let ids = seen.get(projectId);
  if (!ids) seen.set(projectId, (ids = new Map()));
  const now = Date.now();
  if (ids.has(id) && now - ids.get(id) < SEEN_TTL_MS) return false;
  ids.set(id, now);
  if (ids.size > SEEN_MAX) {
    for (const [key, at] of ids) if (now - at > SEEN_TTL_MS || ids.size > SEEN_MAX) ids.delete(key);
  }
  return true;
}

/** The signed-in app user (X-App-Session of this project), or null. A bad or old session never refuses the log. */
async function appUser(req, projectId) {
  try {
    const session = await sessionFromRequest(req);
    return session && session.projectId === projectId && session.userId != null ? String(session.userId) : null;
  } catch {
    return null;
  }
}

/** POST /api/app/:projectId/logs. Returns { accepted, duplicates }. */
async function receive(req, projectId, body) {
  await checkProject(req, projectId, body.packageName);
  const user = await appUser(req, projectId);
  let accepted = 0;
  let duplicates = 0;
  for (const e of body.entries) {
    if (!firstTime(projectId, e.id)) {
      duplicates += 1;
      continue;
    }
    append({
      kind: 'app',
      source: 'app',
      projectId,
      appUser: user,
      correlationId: e.id, // the "Ref" the user saw: search for it in App Monitor's Correlation ID filter
      method: 'APP',
      path: e.path || '',
      statusCode: 0,
      durationMs: e.durationMs || 0,
      errorCode: `APP_${e.type.toUpperCase().replace(/-/g, '_')}`,
      errorMessage: e.message,
      eventType: e.type,
      occurredAt: e.at,
      screen: e.screen,
      appVersion: body.appVersion,
      environment: body.environment,
      platform: body.platform,
    });
    accepted += 1;
  }
  return { accepted, duplicates };
}

/** Tests only. */
function reset() {
  checks.clear();
  seen.clear();
}

module.exports = { receive, reset };
