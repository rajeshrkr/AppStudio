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
