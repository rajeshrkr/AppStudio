'use strict';

/**
 * The gateway's only path to the business databases (one per environment).
 * Rule 02: everything here is a stored-procedure call -
 *   - discovery uses SQL Server's ODBC catalog procedures sp_stored_procedures / sp_sproc_columns
 *     (they list only what the configured login may execute: "procedures visible to the configured account");
 *   - executions call the registered procedure by name with typed parameters.
 * No SQL text is ever built from user input.
 */
const sql = require('mssql');
const { config } = require('../../shared/config');
const { logger } = require('../../shared/logging/logger');
const { AppError } = require('../../shared/errors/AppError');
const { parametersFromCatalog } = require('./parameterRules');

const pools = new Map();

function notConfigured(target) {
  return new AppError(503, 'GATEWAY_NOT_CONFIGURED', `The ${targetLabel(target)} business database is not configured on the server.`);
}

/**
 * Only a Studio DB-backed project connection { key, label, db } is accepted.
 */
const isProjectTarget = (target) => Boolean(target) && typeof target === 'object';
const targetLabel = (target) => (isProjectTarget(target) ? target.label : target);

function getPool(target) {
  const db = isProjectTarget(target) ? target.db : null;
  const envName = isProjectTarget(target) ? target.key : target;
  if (!db) return Promise.reject(notConfigured(target));
  if (!pools.has(envName)) {
    const pool = new sql.ConnectionPool({
      server: db.server,
      port: db.port,
      database: db.database,
      user: db.user,
      password: db.password,
      requestTimeout: config.gateway.maxTimeoutSeconds * 1000 + 5000, // backstop; per-call timeout cancels earlier
      connectionTimeout: 15000,
      pool: { max: db.poolMax || 5, min: 0, idleTimeoutMillis: 30000 },
      options: { encrypt: db.encrypt, trustServerCertificate: db.trustServerCertificate, enableArithAbort: true },
    });
    pool.on('error', (err) => logger.fatal({ module: 'gateway', action: 'pool-error', environment: targetLabel(target), errorMessage: err.message }, 'Gateway pool error'));
    pools.set(
      envName,
      pool.connect().catch((err) => {
        pools.delete(envName);
        throw err;
      }),
    );
  }
  return pools.get(envName);
}

/** mssql type for a registered parameter definition. */
function sqlTypeOf(def) {
  const t = def.sqlType;
  const map = {
    tinyint: sql.TinyInt,
    smallint: sql.SmallInt,
    int: sql.Int,
    bigint: sql.BigInt,
    bit: sql.Bit,
    money: sql.Money,
    smallmoney: sql.SmallMoney,
    float: sql.Float,
    real: sql.Real,
    date: sql.Date,
    datetime: sql.DateTime,
    smalldatetime: sql.SmallDateTime,
    datetime2: sql.DateTime2(3),
    datetimeoffset: sql.DateTimeOffset(3),
    time: sql.Time(0),
    uniqueidentifier: sql.UniqueIdentifier,
    ntext: sql.NText,
    text: sql.Text,
  };
  if (t === 'decimal' || t === 'numeric') return sql[t === 'decimal' ? 'Decimal' : 'Numeric'](def.precision || 18, def.scale || 0);
  if (t === 'nvarchar' || t === 'sysname') return sql.NVarChar(def.maxLength || sql.MAX);
  if (t === 'varchar') return sql.VarChar(def.maxLength || sql.MAX);
  if (t === 'nchar') return sql.NChar(def.maxLength || 1);
  if (t === 'char') return sql.Char(def.maxLength || 1);
  return map[t] || sql.NVarChar(sql.MAX);
}

function typeName(type) {
  if (!type) return 'unknown';
  return String(type.declaration || type.name || 'unknown').toLowerCase();
}

const realClient = {
  isConfigured: (target) => isProjectTarget(target) && Boolean(target.db),

  /** [{ schema, name }] the gateway login can execute. */
  async listProcedures(envName) {
    const pool = await getPool(envName);
    const result = await pool.request().execute('sp_stored_procedures');
    return (result.recordset || [])
      .filter((r) => !['sys', 'INFORMATION_SCHEMA'].includes(r.PROCEDURE_OWNER))
      .map((r) => ({ schema: r.PROCEDURE_OWNER, name: String(r.PROCEDURE_NAME).replace(/;\d+$/, '') }))
      .filter((p) => !p.name.startsWith('dt_'));
  },

  /** Parameter definitions, or null when the procedure is not visible to the gateway login. */
  async getProcedureParameters(envName, schema, name) {
    const pool = await getPool(envName);
    const result = await pool
      .request()
      .input('procedure_name', sql.NVarChar(128), name)
      .input('procedure_owner', sql.NVarChar(128), schema)
      .execute('sp_sproc_columns');
    const rows = result.recordset || [];
    return rows.length ? parametersFromCatalog(rows) : null;
  },

  /**
   * Runs a registered procedure. readOnly: inside a transaction that is always rolled back.
   * Rows beyond maxRows per result set are counted but not returned (NFR-005).
   */
  async execute(envName, procedureName, params, { timeoutMs, maxRows, readOnly }) {
    const pool = await getPool(envName);
    const transaction = readOnly ? new sql.Transaction(pool) : null;
    if (transaction) await transaction.begin();
    const request = transaction ? new sql.Request(transaction) : pool.request();
    request.stream = true;
    params.forEach((p) => {
      if (p.direction === 'in') request.input(p.name, sqlTypeOf(p), p.value);
      else request.output(p.name, sqlTypeOf(p), p.value);
    });

    const outcome = await new Promise((resolve) => {
      const resultSets = [];
      let current = null;
      let timedOut = false;
      let settled = false;
      const settle = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => {
        timedOut = true;
        request.cancel();
      }, timeoutMs);
      request.on('recordset', (columns) => {
        current = {
          columns: Object.values(columns)
            .sort((a, b) => a.index - b.index)
            .map((c) => ({ name: c.name, type: typeName(c.type) })),
          rows: [],
          rowCount: 0,
          truncated: false,
        };
        resultSets.push(current);
      });
      request.on('row', (row) => {
        if (!current) return;
        current.rowCount += 1;
        if (current.rows.length < maxRows) current.rows.push(row);
        else current.truncated = true;
      });
      request.on('error', (error) => settle({ error, timedOut }));
      request.on('done', (result) => settle({ resultSets, output: (result && result.output) || {}, returnValue: result ? result.returnValue : undefined }));
      request.execute(procedureName);
    });

    if (transaction) {
      try {
        await transaction.rollback();
      } catch (err) {
        logger.warn(
          { module: 'gateway', action: 'rollback', errorMessage: err.message },
          'Read-only rollback did not complete (procedure may have ended the transaction)',
        );
      }
    }
    if (outcome.error) {
      if (outcome.timedOut || outcome.error.code === 'ECANCEL') {
        const err = new AppError(504, 'GATEWAY_TIMEOUT', `The operation did not finish within ${Math.round(timeoutMs / 1000)} s and was cancelled.`);
        throw err;
      }
      throw outcome.error;
    }
    return { resultSets: outcome.resultSets, outputParameters: outcome.output, returnValue: outcome.returnValue ?? null };
  },
};

let activeClient = realClient;

/** Test/demo harness hook. Production code never calls this. */
function setBusinessDbClient(client) {
  activeClient = client || realClient;
}

const businessDb = {
  isConfigured: (envName) => activeClient.isConfigured(envName),
  listProcedures: (envName) => activeClient.listProcedures(envName),
  getProcedureParameters: (envName, schema, name) => activeClient.getProcedureParameters(envName, schema, name),
  execute: (envName, procedureName, params, options) => activeClient.execute(envName, procedureName, params, options),
};

async function closeBusinessPools() {
  const all = [...pools.values()];
  pools.clear();
  await Promise.all(all.map((p) => p.then((pool) => pool.close()).catch(() => null)));
}

/** Closes the pools of one project's connections (after a connection is changed). */
async function closeProjectPools(projectId) {
  const prefix = `project:${projectId}:`;
  const keys = [...pools.keys()].filter((k) => k.startsWith(prefix));
  await Promise.all(
    keys.map((k) => {
      const p = pools.get(k);
      pools.delete(k);
      return p.then((pool) => pool.close()).catch(() => null);
    }),
  );
}

module.exports = { businessDb, setBusinessDbClient, closeBusinessPools, closeProjectPools, notConfigured, isProjectTarget };
