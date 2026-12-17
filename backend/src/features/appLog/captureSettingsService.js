'use strict';

/**
 * App call capture settings of a project (App Monitor): Full capture (results kept outside Development, for a limited
 * time, for every app user or one) and the project's own sensitive field names. Read through a short cache because
 * every app call needs them; a failed read falls back to the safe default (Full capture off).
 */
const { executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { logger } = require('../../shared/logging/logger');

const CACHE_MS = 30 * 1000;
const cache = new Map(); // projectId -> { at, value }

const parseFields = (json) => {
  try {
    const list = JSON.parse(json || '[]');
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
};
const iso = (v) => (v ? new Date(v).toISOString() : null);

function toSettings(row) {
  return {
    projectId: row ? row.ProjectID : null,
    fullCaptureUntilUtc: row ? iso(row.FullCaptureUntilUtc) : null,
    fullCaptureAppUser: (row && row.FullCaptureAppUser) || null,
    fullCaptureBy: (row && row.FullCaptureByName) || null,
    sensitiveFields: row ? parseFields(row.SensitiveFieldsJson) : [],
    updatedAtUtc: row ? iso(row.UpdatedAtUtc) : null,
  };
}

/** Settings for capturing a call (cached). Never throws. */
async function forCapture(projectId, correlationId) {
  const hit = cache.get(projectId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  try {
    const row = await executeProcedureSingle('MobileCode_ProjectLogSetting_Get_sp', [param.int('ProjectID', Number(projectId))], { correlationId });
    const value = toSettings(row);
    cache.set(projectId, { at: Date.now(), value });
    return value;
  } catch (err) {
    logger.warn({ correlationId, module: 'appMonitor', action: 'captureSettings', errorMessage: err.message }, 'Capture settings not read; results are not kept');
    return toSettings(null);
  }
}

/** Settings for the Studio (not cached). */
async function get(projectId, ctx) {
  return toSettings(await executeProcedureSingle('MobileCode_ProjectLogSetting_Get_sp', [param.int('ProjectID', Number(projectId))], ctx));
}

/** change: { action: 'StartFull' | 'StopFull' | 'SetFields', minutes, appUser, sensitiveFields }. */
async function save(projectId, change, userId, ctx) {
  const row = await executeProcedureSingle(
    'MobileCode_ProjectLogSetting_Save_sp',
    [
      param.int('ProjectID', Number(projectId)),
      param.nvarchar('Action', change.action, 20),
      param.int('Minutes', change.action === 'StartFull' ? change.minutes : null),
      param.nvarchar('AppUser', change.action === 'StartFull' ? change.appUser || null : null, 128),
      param.nvarchar('SensitiveFieldsJson', change.action === 'SetFields' ? JSON.stringify(change.sensitiveFields || []) : null, 2000),
      param.int('UpdatedBy', userId),
      param.nvarchar('CorrelationID', ctx && ctx.correlationId ? ctx.correlationId : null, 64),
    ],
    ctx,
  );
  cache.delete(Number(projectId));
  return toSettings(row);
}

const clearCache = () => cache.clear();

module.exports = { forCapture, get, save, toSettings, clearCache };
