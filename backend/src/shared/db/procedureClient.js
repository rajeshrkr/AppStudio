'use strict';

/**
 * The ONLY path from Studio backend code to the metadata database (Rule 02).
 * Executes MobileCode_ stored procedures with parameterized inputs.
 * No inline SELECT/INSERT/UPDATE/DELETE is permitted anywhere in the backend.
 */
const { logger } = require('../logging/logger');

const PROCEDURE_NAME_PATTERN = /^MobileCode_[A-Za-z0-9_]+sp$/;

/** Parameter descriptor helpers: services declare intent, the executor maps to mssql types. */
const param = {
  int: (name, value) => ({ name, type: 'Int', value }),
  bigInt: (name, value) => ({ name, type: 'BigInt', value }),
  bit: (name, value) => ({ name, type: 'Bit', value }),
  nvarchar: (name, value, length) => ({ name, type: 'NVarChar', length, value }),
  dateTime2: (name, value) => ({ name, type: 'DateTime2', value }),
  binary: (name, value, length) => ({ name, type: 'Binary', length, value }),
};

/** Real executor backed by the mssql pool. */
async function mssqlExecutor(procedureName, params) {
  // Lazy require keeps tests and tooling independent of a live SQL Server.
  const { sql, getPool } = require('./pool');
  const pool = await getPool();
  const request = pool.request();
  for (const p of params) {
    let type;
    // Callers use -1 for SQL Server's MAX length; mssql requires its sql.MAX sentinel.
    if (p.type === 'NVarChar') type = sql.NVarChar(p.length === -1 ? sql.MAX : (p.length || sql.MAX));
    else if (p.type === 'Binary') type = sql.Binary(p.length || 8);
    else if (p.type === 'DateTime2') type = sql.DateTime2(3);
    else type = sql[p.type];
    request.input(p.name, type, p.value === undefined ? null : p.value);
  }
  const result = await request.execute(procedureName);
  return { recordsets: result.recordsets || [] };
}

let activeExecutor = mssqlExecutor;

/** Test/demo harness hook. Production code never calls this. */
function setProcedureExecutor(executor) {
  activeExecutor = executor || mssqlExecutor;
}

async function executeProcedure(procedureName, params = [], context = {}) {
  if (!PROCEDURE_NAME_PATTERN.test(procedureName)) {
    throw new Error(`Refusing to execute non-MobileCode procedure "${procedureName}".`);
  }
  const startedAt = Date.now();
  try {
    const result = await activeExecutor(procedureName, params);
    logger.debug(
      { correlationId: context.correlationId, module: 'db', action: procedureName, durationMs: Date.now() - startedAt },
      'Stored procedure executed',
    );
    return result;
  } catch (err) {
    logger.warn(
      {
        correlationId: context.correlationId,
        module: 'db',
        action: procedureName,
        durationMs: Date.now() - startedAt,
        sqlNumber: err.number,
        errorCode: err.code,
      },
      'Stored procedure failed',
    );
    // For the Admin error view and the monitor: which Studio procedure failed.
    if (err && typeof err === 'object' && !err.procedureName) {
      try {
        err.procedureName = procedureName;
        if (!err.technicalSource) err.technicalSource = 'Studio database';
      } catch (_) {
        /* frozen error objects keep their own fields */
      }
    }
    throw err;
  }
}

/** Convenience: first row of the first result set, or null. */
async function executeProcedureSingle(procedureName, params, context) {
  const { recordsets } = await executeProcedure(procedureName, params, context);
  return (recordsets[0] && recordsets[0][0]) || null;
}

module.exports = { executeProcedure, executeProcedureSingle, setProcedureExecutor, param, PROCEDURE_NAME_PATTERN };
