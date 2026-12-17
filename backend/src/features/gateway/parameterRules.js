'use strict';

/**
 * Procedure parameter descriptions and value checks for the gateway (FR-BND-002).
 * Pure functions: no database access, fully unit-tested.
 */
const { AppError } = require('../../shared/errors/AppError');

const INTEGER_RANGES = {
  tinyint: [0, 255],
  smallint: [-32768, 32767],
  int: [-2147483648, 2147483647],
  bigint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
};
const DECIMAL_TYPES = ['decimal', 'numeric', 'money', 'smallmoney', 'float', 'real'];
const TEXT_TYPES = ['nvarchar', 'varchar', 'nchar', 'char', 'ntext', 'text', 'sysname'];
const DATE_TYPES = ['date', 'datetime', 'datetime2', 'smalldatetime', 'datetimeoffset'];
const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Types the gateway can pass values for. Others can be registered but not given values. */
const SUPPORTED_TYPES = [...Object.keys(INTEGER_RANGES), 'bit', ...DECIMAL_TYPES, ...TEXT_TYPES, ...DATE_TYPES, 'time', 'uniqueidentifier'];

/**
 * Converts sp_sproc_columns rows into parameter definitions.
 * COLUMN_TYPE: 1 input, 2 input/output, 4 output, 5 return value (skipped), 3 result column (skipped).
 */
function parametersFromCatalog(rows) {
  return (rows || [])
    .filter((r) => [1, 2, 4].includes(Number(r.COLUMN_TYPE)))
    .sort((a, b) => Number(a.ORDINAL_POSITION) - Number(b.ORDINAL_POSITION))
    .map((r) => {
      const sqlType = String(r.TYPE_NAME || '')
        .toLowerCase()
        .replace(/\s+identity$/, '');
      const precision = r.PRECISION == null ? null : Number(r.PRECISION);
      const isText = TEXT_TYPES.includes(sqlType);
      return {
        name: String(r.COLUMN_NAME).replace(/^@/, ''),
        sqlType,
        maxLength: isText ? (precision && precision < 8000 ? precision : null) : null,
        precision: isText ? null : precision,
        scale: r.SCALE == null ? null : Number(r.SCALE),
        direction: Number(r.COLUMN_TYPE) === 1 ? 'in' : Number(r.COLUMN_TYPE) === 2 ? 'inout' : 'out',
        nullable: Number(r.NULLABLE) !== 0,
        supported: SUPPORTED_TYPES.includes(sqlType),
      };
    });
}

function coerceOne(def, raw) {
  if (raw === null || raw === undefined || raw === '') return { ok: true, value: null };
  const t = def.sqlType;
  if (t in INTEGER_RANGES) {
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^-?\d+$/.test(raw.trim()) ? Number(raw) : NaN;
    const [min, max] = INTEGER_RANGES[t];
    if (!Number.isInteger(n) || n < min || n > max) return { ok: false, message: `must be a whole number between ${min} and ${max}` };
    return { ok: true, value: n };
  }
  if (t === 'bit') {
    if (raw === true || raw === 1 || raw === '1' || raw === 'true') return { ok: true, value: true };
    if (raw === false || raw === 0 || raw === '0' || raw === 'false') return { ok: true, value: false };
    return { ok: false, message: 'must be true or false' };
  }
  if (DECIMAL_TYPES.includes(t)) {
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    if (!Number.isFinite(n)) return { ok: false, message: 'must be a number' };
    return { ok: true, value: n };
  }
  if (TEXT_TYPES.includes(t)) {
    if (typeof raw === 'object') return { ok: false, message: 'must be text' };
    const text = String(raw);
    if (def.maxLength && text.length > def.maxLength) return { ok: false, message: `must be at most ${def.maxLength} characters` };
    return { ok: true, value: text };
  }
  if (DATE_TYPES.includes(t)) {
    const date = new Date(raw);
    if (typeof raw === 'object' || Number.isNaN(date.getTime())) return { ok: false, message: 'must be a date (ISO 8601, e.g. 2026-10-23)' };
    return { ok: true, value: date };
  }
  if (t === 'time') {
    if (typeof raw !== 'string' || !/^\d{2}:\d{2}(:\d{2})?$/.test(raw)) return { ok: false, message: 'must be a time (HH:mm or HH:mm:ss)' };
    return { ok: true, value: raw };
  }
  if (t === 'uniqueidentifier') {
    if (typeof raw !== 'string' || !GUID_PATTERN.test(raw)) return { ok: false, message: 'must be a GUID' };
    return { ok: true, value: raw };
  }
  return { ok: false, message: `uses SQL type ${t}, which the gateway cannot pass` };
}

/**
 * Checks request values against the registered parameter list.
 * Returns [{ ...def, value }] for every input parameter that was supplied, plus every output parameter.
 * Throws 400 (VALIDATION_ERROR) listing each problem with a pointer like /parameters/Status.
 */
function coerceParameters(defs, values) {
  const supplied = values && typeof values === 'object' && !Array.isArray(values) ? values : {};
  const byName = new Map((defs || []).map((d) => [d.name.toLowerCase(), d]));
  const errors = [];
  const out = [];
  Object.keys(supplied).forEach((name) => {
    const def = byName.get(name.replace(/^@/, '').toLowerCase());
    if (!def) {
      errors.push({ field: `/parameters/${name}`, message: `"${name}" is not a parameter of this operation.` });
      return;
    }
    if (def.direction === 'out') {
      errors.push({ field: `/parameters/${name}`, message: `"${def.name}" is an output parameter and cannot be given a value.` });
      return;
    }
    const result = coerceOne(def, supplied[name]);
    if (!result.ok) errors.push({ field: `/parameters/${name}`, message: `${def.name} ${result.message}.` });
    else out.push({ ...def, value: result.value });
  });
  if (errors.length) throw AppError.badRequest('Some parameter values are not valid.', errors);
  (defs || []).filter((d) => d.direction !== 'in' && !out.some((o) => o.name === d.name)).forEach((d) => out.push({ ...d, value: null }));
  return out;
}

module.exports = { parametersFromCatalog, coerceParameters, SUPPORTED_TYPES };
