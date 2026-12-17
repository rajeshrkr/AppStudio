# RNLCS V9 — Visual Stored Procedure Builder

## RNLCS_V9_VisualSP_Build_Verification

# Visual SP Builder — Build and UAT Verification

## Automated verification

From the source root, run:

```bash
bash scripts/validate-visual-sp.sh
```

This runs the dependency-free SQL generator tests, installs Studio frontend dependencies, and attempts a Vite production build. The command exits on failure. Internet or a populated npm cache may be required for dependency installation.

## Browser UAT checklist

1. Start Studio and sign in with an authorized development user.
2. Open **Development Tools → Visual SP Builder**.
3. Add parameters and a SELECT block; verify SQL preview and naming (`MobileCode_<Name>_sp`).
4. Add nested IF/ELSE and WHILE blocks; reorder and verify indentation and SQL structure.
5. Add JOIN, GROUP BY, ORDER BY and aggregate expressions; inspect generated SQL.
6. Save a JSON design, reopen it and confirm that all blocks and properties persist.
7. Confirm that invalid parameters, undeclared variables and incomplete control flow block SQL export.
8. Export one `.sql` file and inspect it; ensure no execution or deployment actions are present.
9. Compile the exported script only in an isolated authorized development SQL Server database after review.

## Verification record (2026-11-02)

- Node regression suite: **10/10 passed**.
- Frontend dependencies: **not installed** (npm ci exceeded available execution time).
- React production build: **not completed**.
- Browser UAT: **not performed**.
- SQL Server compilation: **not performed**.

The prototype must not be described as production-ready based on generator tests alone.

## Static Studio integration verification (November 2026)

Run `node scripts/verify-visual-sp-integration.mjs` from the repository root.
It checks the page, SQL generator, registered route, role guard, navigation, export affordance, absence of direct database-execution calls in the builder page, and regression test file. These are static source checks, not browser or security penetration tests.

Run `node --test studio/src/features/visualSp/sqlGenerator.node.test.js` for the generator's 10 regression cases.

Browser UAT still required: log in under each authorized role; open Development Tools → Visual SP Builder; create nested IF/ELSE and WHILE logic; drag and move blocks; edit properties; save/reopen JSON; preview and download SQL; verify invalid logic blocks export; check responsive layout. Review and compile exported SQL in an isolated development SQL Server separately, after manual approval. The Studio tool itself must never execute the script.


---

## RNLCS_V9_Visual_SP_Builder_Prototype

# Visual SP Builder — Development prototype

## Scope
Standalone Studio tool available to Admin, Project Manager and Developer at `/development-tools/visual-sp-builder`. Users manually assemble ordered blocks. No AI, database metadata connection, SQL execution, deployment, or database persistence is provided.

## Usage
1. Enter the procedure name (the generator adds `MobileCode_` and `_sp`), purpose, author and parameters.
2. Add blocks from the toolbox and reorder them using arrow controls. Select a block to edit its fields.
3. Use matching `IF` / `END IF` and `WHILE` / `END WHILE` blocks; an optional `ELSE` must be inside an `IF`.
4. Review validation messages and the generated T-SQL. Download a single `.sql` file when valid.
5. Save and reopen `.json` prototypes locally. These files are not uploaded to the server.

## Supported blocks
SELECT, RETURN DATASET, INSERT, UPDATE, DELETE, DECLARE, SET, IF, ELSE, END IF, WHILE, END WHILE. Values and conditions are manually authored expressions. Identifier and basic unsafe-token validation are included, but this is not a full T-SQL parser or SQL Server compiler. Users must review generated SQL and independently validate it in an authorized development environment before any manual execution.

## Standards
`MobileCode_<Name>_sp`, header comments, `SET NOCOUNT ON`, TRY/CATCH, `MsgCode` 0/1. No dynamic SQL generation, no server-side API, no new SQL Studio objects. Existing consolidated master SQL files are unchanged because this prototype requires no SQL objects.

## Limitations
Simple single-table JOIN, aggregate, GROUP BY and ORDER BY are now available through structured fields. No nested SELECT, drag-and-drop connectors, schema introspection, execution plan, parameter inference, syntax-aware expression parsing, or database-backed draft persistence. SELECT and RETURN DATASET support simple column identifiers, one optional INNER/LEFT/RIGHT JOIN, one aggregate expression, GROUP BY, ORDER BY and an optional manual WHERE expression. Complex SQL expressions are not fully parsed. Complex stored procedures are not yet representable.

### Prototype validation update (2026-11-02)
- Added detection of undeclared `@parameters` and `@variables` referenced in manually entered WHERE, IF, WHILE, INSERT values, UPDATE SET and SET expressions.
- Rejects empty procedure designs, oversized flows, and additional unsupported SQL expression keywords.
- Added duplicate-block action to speed manual logic design.
- Added SQL generator regression test cases in `studio/src/features/visualSp/sqlGenerator.test.js`.
- The expression validator is a restricted prototype, **not** a full T-SQL parser or SQL Server compiler. Generated scripts require developer review. No SQL execution/deployment endpoint is introduced.

## Visual editor enhancements (November 2026)
- Drag blocks by the grip handle to change execution order; arrow buttons remain available for keyboard-friendly ordering.
- Structured dropdowns for JOIN type, aggregate function, sort direction, and variable SQL type.
- Inline guidance for column lists and WHERE expressions.
- Existing deterministic generator and validation remain authoritative.
- Script generation only; no SQL execution or deployment.


## Visual hierarchy and validation update
- IF/ELSE and WHILE blocks now show indentation and nested-level markers based on their execution sequence. Reordering immediately recalculates the visual hierarchy.
- SQL export shows validation status and remains disabled when errors are present.
- SET now requires the referenced variable or parameter to have been declared.
- This is a prototype design tool: the generated SQL is **not** executed or deployed by Studio.


## Manual flow editing improvements

- Add a complete IF/END IF or WHILE/END WHILE pair in one action.
- Insert a block immediately after the selected block or append it at the end.
- JSON design imports reject duplicate/invalid block IDs and malformed parameters.
- This is still script-only: no SQL connection, execution, deployment or AI.

### Limitations

The block model is a prototype and does not guarantee SQL Server compilation. The developer must review the exported SQL before using it in a development database.

### Manual flow stabilization (2026-11-02)
- Corrected indentation for nested `END IF` and `END WHILE` when exporting SQL.
- Prevented duplicate `MobileCode_` prefix / `_sp` suffix in procedure names.
- Limited imported or manually edited procedures to 100 parameters; maximum 200 blocks remains.
- Added regression tests for nesting indentation and procedure naming.
- The tool remains script-only; it does not compile or execute generated SQL.

## Dependency-free SQL generator regression tests

Run from `studio/`:

```bash
node --test src/features/visualSp/sqlGenerator.node.test.js
```

This Node.js built-in test suite verifies the SQL generator without installing Vitest. It does not substitute for a React production build, browser interaction testing, or SQL Server compilation. The Visual SP Builder remains a script-only prototype: it never executes or deploys generated SQL.
