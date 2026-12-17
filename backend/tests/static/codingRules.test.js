'use strict';

/**
 * Static conformance checks for the frozen coding standards (Rules 01, 02, 04, 10).
 */
const fs = require('fs');
const path = require('path');
const { listSqlFiles } = require('../../scripts/sqlScriptFiles');

const SRC_DIR = path.resolve(__dirname, '../../src');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = path.join(dir, d.name);
    return d.isDirectory() ? walk(full) : [full];
  });
}

const sqlText = listSqlFiles()
  .map((f) => fs.readFileSync(f, 'utf8'))
  .join('\n');

describe('Rule 01 - SQL object naming', () => {
  const grab = (re) => [...sqlText.matchAll(re)].map((m) => m[1]);

  test('tables use MobileCode_ prefix', () => {
    const tables = grab(/CREATE\s+TABLE\s+(?:dbo\.)?(\w+)/gi);
    expect(tables.length).toBeGreaterThanOrEqual(5);
    tables.forEach((t) => expect(t).toMatch(/^MobileCode_[A-Za-z]+$/));
  });

  test('stored procedures are MobileCode_<Action>sp', () => {
    const procs = grab(/CREATE\s+(?:OR\s+ALTER\s+)?PROCEDURE\s+(?:dbo\.)?(\w+)/gi);
    expect(procs.length).toBeGreaterThanOrEqual(18);
    procs.forEach((p) => expect(p).toMatch(/^MobileCode_\w+sp$/));
  });

  test('views, functions, indexes, PKs and FKs follow conventions', () => {
    grab(/CREATE\s+(?:OR\s+ALTER\s+)?VIEW\s+(?:dbo\.)?(\w+)/gi).forEach((v) => expect(v).toMatch(/^MobileCode_vw_\w+$/));
    grab(/CREATE\s+(?:OR\s+ALTER\s+)?FUNCTION\s+(?:dbo\.)?(\w+)/gi).forEach((f) => expect(f).toMatch(/^MobileCode_fn_\w+$/));
    grab(/INDEX\s+(\w+)\s+ON/gi).forEach((i) => expect(i).toMatch(/^IX_MobileCode_\w+$/));
    grab(/CONSTRAINT\s+(PK_\w+)/gi).forEach((k) => expect(k).toMatch(/^PK_MobileCode_\w+$/));
    grab(/CONSTRAINT\s+(FK_\w+)/gi).forEach((k) => expect(k).toMatch(/^FK_MobileCode_\w+$/));
  });
});

describe('Rule 10 - numeric identities', () => {
  test('ProjectID and ScreenID are INT IDENTITY, never UNIQUEIDENTIFIER', () => {
    expect(sqlText).toMatch(/ProjectID\s+INT\s+IDENTITY\(1,1\)/i);
    expect(sqlText).toMatch(/ScreenID\s+INT\s+IDENTITY\(1,1\)/i);
    expect(sqlText).not.toMatch(/UNIQUEIDENTIFIER|NEWID\(\)/i);
  });
});

describe('Rule 02 - stored-procedure-only access from backend code', () => {
  const files = walk(SRC_DIR).filter((f) => f.endsWith('.js'));

  test('no inline SQL DML/queries in backend source', () => {
    const offenders = files.filter((f) => /\b(SELECT\s+[\w*]|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b/i.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  test('no use of request.query / request.batch outside migration tooling', () => {
    const offenders = files.filter((f) => /\.(query|batch)\s*\(/.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  test('every procedure called by the backend exists in the database scripts', () => {
    const called = new Set(files.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/'(MobileCode_\w+sp)'/g)].map((m) => m[1])));
    const defined = new Set([...sqlText.matchAll(/PROCEDURE\s+(?:dbo\.)?(MobileCode_\w+sp)/gi)].map((m) => m[1]));
    [...called].forEach((name) => expect(defined.has(name)).toBe(true));
  });
});

describe('Rule 04 - JavaScript naming', () => {
  test('backend source files are camelCase (classes PascalCase)', () => {
    walk(SRC_DIR)
      .filter((f) => f.endsWith('.js'))
      .forEach((f) => {
        expect(path.basename(f, '.js')).toMatch(/^([a-z][A-Za-z0-9]*|AppError)$/);
      });
  });
});

describe('Nested procedures do not leak result sets', () => {
  // MobileCode_AuditLog_Insertsp is EXECuted inside other procedures; a result set there arrives before the
  // caller's own row and the backend reads the wrong row (e.g. /projects/undefined after Create project).
  test('MobileCode_AuditLog_Insertsp returns its id only on request', () => {
    const bodies = [...sqlText.matchAll(/CREATE\s+OR\s+ALTER\s+PROCEDURE\s+(?:dbo\.)?MobileCode_AuditLog_Insertsp([\s\S]*?)\nGO/gi)].map((m) => m[1]);
    expect(bodies.length).toBeGreaterThanOrEqual(1);
    bodies.forEach((body) => {
      expect(body).toMatch(/@ReturnId\s+BIT\s*=\s*0/i);
      const selects = body.match(/^\s*(?:IF[^\n]*\n\s*)?SELECT\s+CAST\(SCOPE_IDENTITY\(\)[^\n]*/gim) || [];
      selects.forEach((s) => expect(s).toMatch(/IF\s+@ReturnId\s*=\s*1/i));
    });
  });
});
