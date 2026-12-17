'use strict';

/**
 * Schema discovery helpers (FR-BND-004): turn a sample execution into the stored field list,
 * detecting JSON text columns automatically. Administrators can override the result manually.
 * Pure functions.
 */
const MAX_SAMPLE_ROWS = 50;
const MAX_JSON_PATHS = 100;
const MAX_DEPTH = 5;

function parseJsonText(value) {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!(text.startsWith('{') || text.startsWith('['))) return undefined;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Leaf paths in the Design JSON path subset: $.a.b, $.items[0].name. */
function collectPaths(value, prefix, paths, depth) {
  if (paths.size >= MAX_JSON_PATHS) return;
  if (Array.isArray(value)) {
    paths.add(prefix);
    if (value.length && depth < MAX_DEPTH) collectPaths(value[0], `${prefix}[0]`, paths, depth + 1);
    return;
  }
  if (value && typeof value === 'object' && depth < MAX_DEPTH) {
    Object.keys(value).forEach((key) => {
      if (/^[A-Za-z_]\w*$/.test(key)) collectPaths(value[key], `${prefix}.${key}`, paths, depth + 1);
    });
    return;
  }
  paths.add(prefix);
}

/** A column is JSON when every non-empty sampled value parses as a JSON object or array. */
function inferField(column, rows) {
  const samples = rows
    .slice(0, MAX_SAMPLE_ROWS)
    .map((r) => r[column.name])
    .filter((v) => v !== null && v !== undefined && v !== '');
  const parsed = samples.map(parseJsonText);
  const isJson = samples.length > 0 && parsed.every((p) => p !== undefined);
  const field = { name: column.name, type: column.type || 'unknown', isJson };
  if (isJson) {
    const paths = new Set();
    parsed.forEach((p) => collectPaths(p, '$', paths, 0));
    field.jsonPaths = [...paths].filter((p) => p !== '$').sort();
  }
  return field;
}

/** resultSets: [{ columns: [{ name, type }], rows: [...] }] -> [{ index, fields: [...] }] */
function inferResultSets(resultSets) {
  return (resultSets || []).map((rs, index) => ({ index, fields: (rs.columns || []).map((c) => inferField(c, rs.rows || [])) }));
}

/** Validates a manually edited field list before it is stored. Returns a list of problems. */
function checkResultSets(resultSets) {
  const errors = [];
  if (!Array.isArray(resultSets)) return [{ field: '/resultSets', message: 'Result sets must be a list.' }];
  if (resultSets.length > 20) errors.push({ field: '/resultSets', message: 'At most 20 result sets.' });
  resultSets.forEach((rs, i) => {
    if (!rs || !Array.isArray(rs.fields)) {
      errors.push({ field: `/resultSets/${i}/fields`, message: 'Each result set needs a list of fields.' });
      return;
    }
    const names = new Set();
    rs.fields.forEach((f, j) => {
      const at = `/resultSets/${i}/fields/${j}`;
      if (!f || typeof f.name !== 'string' || !f.name.trim() || f.name.length > 128)
        errors.push({ field: `${at}/name`, message: 'Field name is required (max 128).' });
      else if (names.has(f.name.toLowerCase())) errors.push({ field: `${at}/name`, message: `Field "${f.name}" appears twice.` });
      else names.add(f.name.toLowerCase());
      if (f && f.jsonPaths !== undefined) {
        if (!Array.isArray(f.jsonPaths) || f.jsonPaths.some((p) => typeof p !== 'string' || !/^\$(\.[A-Za-z_]\w*|\[\d+\])*$/.test(p))) {
          errors.push({ field: `${at}/jsonPaths`, message: 'JSON paths look like $.totals.open or $.items[0].name.' });
        }
      }
    });
  });
  return errors;
}

/** Normalizes stored/edited result sets into the canonical shape. */
function normalizeResultSets(resultSets) {
  return resultSets.map((rs, index) => ({
    index,
    fields: rs.fields.map((f) => ({
      name: f.name.trim(),
      type: f.type ? String(f.type) : 'unknown',
      isJson: Boolean(f.isJson),
      ...(f.isJson ? { jsonPaths: [...new Set(f.jsonPaths || [])].sort() } : {}),
    })),
  }));
}

module.exports = { inferResultSets, checkResultSets, normalizeResultSets, parseJsonText };
