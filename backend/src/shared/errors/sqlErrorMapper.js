'use strict';

/**
 * Translates SQL Server / mssql failures into AppErrors with clear messages (Rule 06).
 * The rules live in errorDetails.explainError; SQL names and numbers go to `technical` (shown to Admin only).
 */
const { explainError } = require('./errorDetails');

function mapSqlError(err, context) {
  return explainError(err, context);
}

module.exports = { mapSqlError };
