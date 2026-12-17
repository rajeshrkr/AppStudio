'use strict';

/**
 * Request / response capture of app calls (App Monitor › call details).
 *
 * What is kept for one call (a stored procedure, run directly or through the Generic API):
 *   request   the parameters and their values                                  always
 *   response  the result sets (first rows), output parameters, return value    Development: always
 *                                                                               other environments: only while
 *                                                                               Full capture is on (project setting)
 *   error     code and message                                                   always
 * Sensitive values are masked here, on the server, before anything is written: names like password, OTP, token,
 * Aadhaar, PAN, card / account number, plus the project's own sensitive fields. Sizes are capped.
 * Pure functions: no I/O (settings are read by features/appLog/captureSettingsService.js).
 */

const MASK = '***';
const MAX_ROWS = 50; // per result set
const MAX_TEXT = 2000; // characters of one value
const MAX_BYTES = 64 * 1024; // whole capture
const MAX_DEPTH = 6;

// Matched anywhere in the field name (letters and digits only, lower case): "UserPassword", "otp_code", "x-api-key".
const CONTAINS = ['password', 'passwd', 'pwd', 'otp', 'mpin', 'token', 'secret', 'apikey', 'authorization', 'aadhaar', 'aadhar', 'cvv', 'cardno', 'cardnumber', 'accountno', 'accountnumber', 'bankaccount', 'signature'];
// Matched as the whole name only ("Pin" yes, "PinCode" no; "PAN" yes, "Company" no).
const EXACT = ['pin', 'pan', 'panno', 'pannumber', 'uid', 'uidno', 'accno', 'acno'];

const normalize = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Default sensitive name rules, for the Studio (shown next to the project's own list). */
const DEFAULT_RULES = { contains: CONTAINS, exact: EXACT };

/** Is a field with this name sensitive? `extra`: the project's own field names. */
function isSensitive(name, extra = []) {
  const n = normalize(name);
  if (!n) return false;
  if (EXACT.includes(n) || CONTAINS.some((c) => n.includes(c))) return true;
  return extra.some((x) => normalize(x) === n);
}

const clip = (v) => (typeof v === 'string' && v.length > MAX_TEXT ? `${v.slice(0, MAX_TEXT)}… (${v.length} characters)` : v);

/** A copy of `value` with sensitive fields masked, long text cut and deep nesting stopped. */
function mask(value, extra = [], depth = 0) {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === 'string') return clip(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return `(binary, ${value.length} bytes)`;
  if (depth >= MAX_DEPTH) return '(nested too deep)';
  if (Array.isArray(value)) return value.slice(0, MAX_ROWS).map((v) => mask(v, extra, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = isSensitive(k, extra) && v !== null && v !== undefined && v !== '' ? MASK : mask(v, extra, depth + 1);
    }
    return out;
  }
  return String(value);
}

/** Result sets as kept: columns, total rows, the first rows (masked). */
function resultSetsOf(resultSets, extra, maxRows = MAX_ROWS) {
  return (resultSets || []).slice(0, 10).map((rs) => {
    const rows = Array.isArray(rs.rows) ? rs.rows : [];
    const total = Number.isFinite(Number(rs.rowCount)) ? Number(rs.rowCount) : rows.length;
    return {
      columns: (rs.columns || Object.keys(rows[0] || {})).map(String).slice(0, 200),
      rowCount: total,
      rows: rows.slice(0, maxRows).map((r) => mask(r, extra)),
      truncated: Boolean(rs.truncated) || total > Math.min(rows.length, maxRows),
    };
  });
}

const sizeOf = (o) => Buffer.byteLength(JSON.stringify(o), 'utf8');

/** Keep the capture under MAX_BYTES: fewer rows first, then no rows. */
function fit(capture) {
  if (sizeOf(capture) <= MAX_BYTES || !capture.response) return capture;
  for (const rows of [20, 5, 0]) {
    capture.response.resultSets.forEach((rs) => {
      if (rs.rows.length > rows) {
        rs.rows = rs.rows.slice(0, rows);
        rs.truncated = true;
      }
    });
    capture.response.cut = 'Too large: fewer rows kept.';
    if (sizeOf(capture) <= MAX_BYTES) return capture;
  }
  capture.response = { cut: 'Too large to keep.', rowCounts: capture.response.resultSets.map((rs) => rs.rowCount) };
  if (sizeOf(capture) > MAX_BYTES) capture.request = { cut: 'Too large to keep.' };
  return capture;
}

/** Is Full capture on for this call? settings: { fullCaptureUntilUtc, fullCaptureAppUser }. */
function fullCaptureOn(settings, appUser, now = Date.now()) {
  if (!settings || !settings.fullCaptureUntilUtc) return false;
  const until = Date.parse(settings.fullCaptureUntilUtc);
  if (!Number.isFinite(until) || until <= now) return false;
  if (!settings.fullCaptureAppUser) return true;
  return String(appUser ?? '').toLowerCase() === String(settings.fullCaptureAppUser).toLowerCase();
}

/**
 * The capture of one call.
 * call: { environment ('development' | other), operation ('schema.procedure'), mode ('Direct SP' | 'Generic API' | ...),
 *         parameters, result: { resultSets, outputParameters, returnValue, httpStatus }, error: { code, message },
 *         appUser, durationMs }
 * settings: the project's capture settings ({ fullCaptureUntilUtc, fullCaptureAppUser, sensitiveFields }).
 */
function buildCapture(call, settings = {}, now = Date.now()) {
  const extra = Array.isArray(settings.sensitiveFields) ? settings.sensitiveFields : [];
  const development = String(call.environment || '').toLowerCase() === 'development';
  const full = fullCaptureOn(settings, call.appUser, now);
  const withResults = development || full;
  const capture = {
    v: 1,
    environment: call.environment || null,
    operation: call.operation || null,
    mode: call.mode || null,
    appUser: call.appUser ?? null,
    durationMs: Number(call.durationMs) || 0,
    request: { parameters: mask(call.parameters || {}, extra) },
    response: null,
    resultsKept: withResults ? (development ? 'Development' : 'Full capture') : 'No',
  };
  if (call.result) {
    if (call.result.httpStatus !== undefined) capture.upstreamStatus = Number(call.result.httpStatus) || null;
    if (withResults) {
      capture.response = {
        resultSets: resultSetsOf(call.result.resultSets, extra),
        outputParameters: mask(call.result.outputParameters || {}, extra),
        returnValue: call.result.returnValue ?? null,
      };
    } else {
      // Outside Development without Full capture: only how many rows came back.
      capture.rowCounts = (call.result.resultSets || []).map((rs) => Number(rs.rowCount ?? (rs.rows || []).length) || 0);
    }
  }
  if (call.error) capture.error = { code: String(call.error.code || '').slice(0, 80), message: String(call.error.message || '').slice(0, 500) };
  return fit(capture);
}

module.exports = { buildCapture, isSensitive, mask, fullCaptureOn, DEFAULT_RULES, MASK, MAX_ROWS, MAX_BYTES };
