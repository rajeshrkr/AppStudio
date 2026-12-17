'use strict';
// Review-only mock SQL exporter. Never connects to or executes against MockDB.
const assert = (ok, message) => { if (!ok) { const e = new Error(message); e.status = 422; throw e; } };
const safeName = (s) => String(s || '').replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '').slice(0, 35);
const sqlString = (s) => `N'${String(s).replace(/'/g, "''")}'`;
function generateMockSql(blueprint) {
  assert(blueprint && blueprint.format === 'RNLCS_AI_PROJECT_BLUEPRINT' && blueprint.mockOnly === true, 'A mock-only Studio blueprint is required.');
  assert(Array.isArray(blueprint.screens) && blueprint.screens.length >= 1 && blueprint.screens.length <= 12, 'Invalid screen count.');
  const project = safeName(blueprint.projectName);
  assert(project && project.length >= 2, 'Project name is required.');
  const tables = [], procedures = [], seeds = [], objects = [], seen = new Set();
  for (const screen of blueprint.screens) {
    assert(Array.isArray(screen.mockData) && screen.mockData.length <= 4, 'Invalid mock datasets.');
    for (const data of screen.mockData) {
      assert(Array.isArray(data.rows) && data.rows.length <= 20, 'Mock dataset exceeds 20 records.');
      const key = safeName(data.key);
      assert(key, 'Mock dataset name is required.');
      const name = `MobileCode_Mock_${project}_${key}`;
      assert(name.length <= 128 && !seen.has(name.toLowerCase()), `Duplicate or invalid mock dataset: ${name}`);
      seen.add(name.toLowerCase());
      const columns = new Map();
      for (const row of data.rows) {
        assert(row && typeof row === 'object' && !Array.isArray(row), 'Invalid mock row.');
        assert(Object.keys(row).length <= 20, 'Too many columns.');
        for (const [raw, value] of Object.entries(row)) {
          const col = safeName(raw);
          assert(col && col.toLowerCase() !== 'mockrowid', 'Invalid mock column name.');
          assert(value === null || ['string', 'number', 'boolean'].includes(typeof value), 'Unsupported mock value.');
          const type = typeof value === 'boolean' ? 'BIT' : typeof value === 'number' ? 'FLOAT' : 'NVARCHAR(500)';
          if (columns.has(col)) {
            assert(columns.get(col).original === raw, 'Mock column name collision.');
            const oldType = columns.get(col).type;
            assert(value === null || oldType === type, `Mixed mock data types for ${col}.`);
          } else columns.set(col, { original: raw, type: value === null ? null : type });
        }
      }
      assert(columns.size > 0, `Dataset ${key} has no fields; SQL schema cannot be inferred.`);
      for (const [col, definition] of columns) {
        assert(definition.type, `Column ${col} contains only nulls; provide one typed mock value.`);
      }
      const defs = [...columns].map(([c, v]) => `  [${c}] ${v.type} NULL`);
      tables.push(`IF OBJECT_ID(N'dbo.${name}', N'U') IS NULL\nBEGIN\n  CREATE TABLE dbo.[${name}] (\n  [MockRowID] INT IDENTITY(1,1) PRIMARY KEY,\n${defs.join(',\n')}\n  );\nEND;\nGO`);
      // Parameterized mock-only write procedures. Generated SQL is downloaded for
      // explicit PM review and never executed by the AI exporter.
      const colNames = [...columns.keys()];
      const inputParams = [...columns].map(([c,v]) => `  @${c} ${v.type} = NULL`).join(',\n');
      const insertProc = `${name}_Create_sp`;
      const updateProc = `${name}_Update_sp`;
      const deleteProc = `${name}_Delete_sp`;
      procedures.push(`CREATE OR ALTER PROCEDURE dbo.[${insertProc}]\n${inputParams}\nAS\nBEGIN\n  SET NOCOUNT ON;\n  INSERT INTO dbo.[${name}] (${colNames.map(c=>`[${c}]`).join(', ')}) VALUES (${colNames.map(c=>`@${c}`).join(', ')});\n  SELECT CAST(0 AS INT) AS MsgCode, N'Created' AS Msg, CAST(SCOPE_IDENTITY() AS INT) AS MockRowID;\nEND;\nGO`);
      procedures.push(`CREATE OR ALTER PROCEDURE dbo.[${updateProc}]\n  @MockRowID INT,\n${inputParams}\nAS\nBEGIN\n  SET NOCOUNT ON;\n  UPDATE dbo.[${name}] SET ${colNames.map(c=>`[${c}] = @${c}`).join(', ')} WHERE [MockRowID] = @MockRowID;\n  IF @@ROWCOUNT = 0 SELECT CAST(1 AS INT) AS MsgCode, N'Mock record not found' AS Msg;\n  ELSE SELECT CAST(0 AS INT) AS MsgCode, N'Updated' AS Msg;\nEND;\nGO`);
      procedures.push(`CREATE OR ALTER PROCEDURE dbo.[${deleteProc}]\n  @MockRowID INT\nAS\nBEGIN\n  SET NOCOUNT ON;\n  DELETE FROM dbo.[${name}] WHERE [MockRowID] = @MockRowID;\n  IF @@ROWCOUNT = 0 SELECT CAST(1 AS INT) AS MsgCode, N'Mock record not found' AS Msg;\n  ELSE SELECT CAST(0 AS INT) AS MsgCode, N'Deleted' AS Msg;\nEND;\nGO`);
      const proc = `${name}_List_sp`;
      procedures.push(`CREATE OR ALTER PROCEDURE dbo.[${proc}]\nAS\nBEGIN\n  SET NOCOUNT ON;\n  SELECT CAST(0 AS INT) AS MsgCode, N'Success' AS Msg;\n  SELECT ${[...columns.keys()].map(c => `[${c}]`).join(', ')} FROM dbo.[${name}] ORDER BY [MockRowID];\nEND;\nGO`);
      // Seed only on an empty table, avoiding repeated inserts on reruns.
      const statements = data.rows.map(row => {
        const cols = [...columns.keys()];
        const values = [...columns].map(([, c]) => {
          const v = row[c.original];
          if (v === null || v === undefined) return 'NULL';
          if (typeof v === 'boolean') return v ? '1' : '0';
          if (typeof v === 'number') { assert(Number.isFinite(v), 'Invalid numeric value.'); return String(v); }
          return sqlString(String(v).slice(0, 500));
        });
        return `  INSERT INTO dbo.[${name}] (${cols.map(c => `[${c}]`).join(', ')}) VALUES (${values.join(', ')});`;
      });
      if (statements.length) seeds.push(`IF NOT EXISTS (SELECT 1 FROM dbo.[${name}])\nBEGIN\n${statements.join('\n')}\nEND;\nGO`);
      objects.push({ table: name, listProcedure: proc, createProcedure: insertProc, updateProcedure: updateProc, deleteProcedure: deleteProc, screen: String(screen.name).slice(0, 90), dataset: String(data.key).slice(0, 50) });
    }
  }
  assert(objects.length > 0, 'No mock datasets available to export.');
  const header = '-- RNLCS V9 MockDB SQL | REVIEW BEFORE EXECUTION\n-- Target: MobileCode_MockDB ONLY. Do not run in Studio DB or production.\n-- No CREATE DATABASE or USE statements are generated. Select the target database explicitly.\nIF DB_NAME() <> N\'MobileCode_MockDB\' THROW 51000, \'Wrong database: expected MobileCode_MockDB\', 1;\nGO\nSET NOCOUNT ON;\nGO\n';
  const verifyLines = [
    '-- RNLCS V9 MockDB object verification. Run only in the authorized MockDB.',
    `IF DB_NAME() <> N'MobileCode_MockDB' THROW 51000, 'Wrong database: expected MobileCode_MockDB', 1;`,
    'DECLARE @Missing TABLE (ObjectName NVARCHAR(128), ObjectType VARCHAR(12));',
  ];
  for (const obj of objects) {
    verifyLines.push(`IF OBJECT_ID(N'dbo.${obj.table}', N'U') IS NULL INSERT INTO @Missing VALUES (N'${obj.table}', 'TABLE');`);
    for (const procName of [obj.listProcedure, obj.createProcedure, obj.updateProcedure, obj.deleteProcedure]) {
      verifyLines.push(`IF OBJECT_ID(N'dbo.${procName}', N'P') IS NULL INSERT INTO @Missing VALUES (N'${procName}', 'PROCEDURE');`);
    }
  }
  verifyLines.push('SELECT ObjectName, ObjectType FROM @Missing ORDER BY ObjectType, ObjectName;',
    `IF EXISTS (SELECT 1 FROM @Missing) THROW 51001, 'MockDB objects missing; preview must remain disabled', 1;`,
    `SELECT CAST(0 AS INT) AS MsgCode, N'MockDB objects verified' AS Msg;`);
  const bindings = objects.map(obj => ({
    screen: obj.screen, dataset: obj.dataset, mockTable: obj.table,
    list: { procedure: obj.listProcedure, parameters: [] },
    create: { procedure: obj.createProcedure },
    update: { procedure: obj.updateProcedure, key: 'MockRowID' },
    delete: { procedure: obj.deleteProcedure, key: 'MockRowID' },
    executionMode: 'manual-review-required',
  }));
  return { sql: [header, ...tables, ...procedures, ...seeds].join('\n\n'),
    verificationSql: verifyLines.join('\n'), bindings,
    manifest: { format: 'RNLCS_MOCK_SQL_EXPORT', version: 2, projectName: blueprint.projectName, database: 'MobileCode_MockDB', studioDatabase: 'Studio DB (configured environment; never MockDB)', objects, executableWorkflows: false, mockCrudProcedures: true, requiresManualReview: true, sourceDatabaseAccess: false } };
}
module.exports = { generateMockSql };
