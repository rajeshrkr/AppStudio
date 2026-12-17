# RNLCS V9 — MockDB export and verification

## Purpose
The Project Manager exports a globally accepted AI Studio blueprint. The export endpoint returns SQL for mock tables, CRUD procedures and sample records; a separate verification SQL script; an object manifest; and proposed Studio procedure bindings.

## Export contract
`POST /api/ai-project-builder/projects/:projectId/export-mock-sql` requires authenticated Project Manager access, Admin-enabled AI, `accepted: true`, and an unchanged assigned component release.

Response properties:
- `sql`: mock table, procedure, seed SQL for manual review and execution.
- `verificationSql`: checks the database name and existence of every expected table and procedure. Missing objects raise SQL error 51001.
- `bindings`: screen/dataset mapping and CRUD procedure names, for subsequent Studio binding integration; these are not active bindings yet.
- `manifest`: generated object inventory and explicit non-executable-workflow flags.

## Execution
1. Review SQL and generated schema. Never execute in a production or source database.
2. Connect to the isolated `MobileCode_MockDB` with a restricted authorized account.
3. Execute `sql`, then execute `verificationSql` against that same database.
4. Verify Studio bindings and permissions separately before permitting runtime preview.

## Safety and limitations
The exporter does not open a database connection or execute generated SQL. The verification script is downloadable, not automatically executed. It checks object existence and database identity, not full parameter/result signatures. The `bindings` payload is a proposal and does not write Studio metadata. Complete MockDB-backed UAT execution remains pending.

Columns with incompatible non-null types are rejected. All-null columns are rejected because the schema cannot be inferred safely. SQL object names are restricted to sanitized identifiers.
