'use strict';

const fs = require('fs');
const path = require('path');

const DATABASE_DIR = path.resolve(__dirname, '../../database');
/** Consolidated base scripts (V9 base without the modular database/ folder): tables, then stored procedures. */
const CONSOLIDATED_DIR = path.resolve(__dirname, '../../sql');
const CONSOLIDATED_FILES = ['01_MobileCode_Base_Tables.sql', '02_MobileCode_Base_StoredProcedures.sql'];
/** Deployment order: tables -> functions -> views -> stored procedures. */
const FOLDERS = ['tables', 'functions', 'views', 'sps'];

function listSqlFiles() {
  if (!FOLDERS.some((folder) => fs.existsSync(path.join(DATABASE_DIR, folder)))) {
    return CONSOLIDATED_FILES.map((f) => path.join(CONSOLIDATED_DIR, f)).filter((f) => fs.existsSync(f));
  }
  return FOLDERS.flatMap((folder) => {
    const dir = path.join(DATABASE_DIR, folder);
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((f) => f.toLowerCase().endsWith('.sql'))
      .sort()
      .map((f) => path.join(dir, f));
  });
}

/** Splits a script into batches on lines containing only GO (sqlcmd semantics). */
function splitBatches(sqlText) {
  return sqlText
    .split(/^\s*GO\s*;?\s*$/gim)
    .map((b) => b.trim())
    .filter((b) => b.length > 0);
}

module.exports = { DATABASE_DIR, CONSOLIDATED_DIR, listSqlFiles, splitBatches };
