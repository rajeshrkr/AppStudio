'use strict';

/** Converts a SQL ROWVERSION buffer to base64 for API clients. */
function toRowVersion(value) {
  return Buffer.isBuffer(value) ? value.toString('base64') : null;
}

/** Converts an API base64 rowVersion back to a buffer for SQL. */
function fromRowVersion(value) {
  return value ? Buffer.from(value, 'base64') : null;
}

function toIso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toPagination(rows, pageNumber, pageSize) {
  const totalCount = rows.length > 0 ? Number(rows[0].TotalCount) : 0;
  return {
    pageNumber,
    pageSize,
    totalCount,
    totalPages: totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize),
  };
}

module.exports = { toRowVersion, fromRowVersion, toIso, toPagination };
