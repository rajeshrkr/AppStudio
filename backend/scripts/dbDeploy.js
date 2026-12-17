'use strict';

/**
 * Deploys the version-controlled MobileCode_ database objects (DDL migration tooling).
 * Usage: npm run db:deploy [-- --create-db]
 * This is deployment tooling, not application data access; the running app uses stored procedures only.
 */
const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const { config } = require('../src/shared/config');
const { buildPoolConfig } = require('../src/shared/db/pool');
const { listSqlFiles, splitBatches } = require('./sqlScriptFiles');

const DB_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,99}$/;

async function ensureDatabase() {
  if (!DB_NAME_PATTERN.test(config.db.database)) throw new Error('DB_NAME contains unsupported characters.');
  const master = await new sql.ConnectionPool(buildPoolConfig('master')).connect();
  try {
    await master
      .request()
      .input('DbName', sql.NVarChar(128), config.db.database)
      .batch(`IF DB_ID(@DbName) IS NULL EXEC(N'CREATE DATABASE ' + QUOTENAME(@DbName));`);
    console.log(`Database ${config.db.database} is present.`);
  } finally {
    await master.close();
  }
}

async function main() {
  if (process.argv.includes('--create-db')) await ensureDatabase();

  const pool = await new sql.ConnectionPool(buildPoolConfig()).connect();
  try {
    for (const file of listSqlFiles()) {
      const batches = splitBatches(fs.readFileSync(file, 'utf8'));
      process.stdout.write(`Applying ${path.relative(process.cwd(), file)} (${batches.length} batches) ... `);
      for (const batch of batches) {
        await pool.request().batch(batch);
      }
      console.log('done');
    }
    console.log('Database deployment complete.');
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error(`Deployment failed: ${err.message}`);
  process.exit(1);
});
