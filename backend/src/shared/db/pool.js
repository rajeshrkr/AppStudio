'use strict';

const sql = require('mssql');
const { config } = require('../config');
const { logger } = require('../logging/logger');

let poolPromise = null;

function buildPoolConfig(databaseOverride) {
  return {
    server: config.db.server,
    port: config.db.port,
    database: databaseOverride || config.db.database,
    user: config.db.user,
    password: config.db.password,
    requestTimeout: config.db.requestTimeoutMs,
    connectionTimeout: config.db.connectionTimeoutMs,
    pool: { max: config.db.poolMax, min: 0, idleTimeoutMillis: 30000 },
    options: {
      encrypt: config.db.encrypt,
      trustServerCertificate: config.db.trustServerCertificate,
      enableArithAbort: true,
    },
  };
}

/** Shared mssql connection pool (lazy, reused, reset on failure). */
function getPool() {
  if (!poolPromise) {
    const pool = new sql.ConnectionPool(buildPoolConfig());
    pool.on('error', (err) => logger.fatal({ module: 'db', action: 'pool-error', errorMessage: err.message }, 'SQL pool error'));
    poolPromise = pool.connect().catch((err) => {
      poolPromise = null;
      throw err;
    });
  }
  return poolPromise;
}

async function closePool() {
  if (poolPromise) {
    const pool = await poolPromise.catch(() => null);
    poolPromise = null;
    if (pool) await pool.close();
  }
}

module.exports = { sql, getPool, closePool, buildPoolConfig };
