# RNLCS V9 — AI Mock SQL Export: technical contract

## Purpose
Project Managers globally review AI-generated native Studio blueprints, then download SQL scripts to manually execute in an isolated MockDB for UAT. This initial implementation exports **read-only** mock data objects; full action simulation remains pending.

## Endpoint
`POST /api/ai-project-builder/projects/:projectId/export-mock-sql` — body `{accepted:true,blueprint:{...}}`. Existing project authorization and Admin AI feature checks apply. The server confirms the current assigned component release matches the blueprint's release ID. It never executes the SQL.

## SQL objects
Each mock dataset produces one table `MobileCode_Mock_<Project>_<Dataset>`, one `MobileCode_Mock_<Project>_<Dataset>_List_sp` and seed inserts guarded against duplication. Procedures return dataset 1 (`MsgCode=0`, `Msg='Success'`) and dataset 2 (mock rows). Names are normalized and duplicate normalized names are rejected. Scripts use SQL Server `GO` separators; execute in the isolated MockDB using an authorized SQL client.

## Current constraints
- No SQL Server schema inspection or deployment has been performed.
- Generated SQL is not a substitute for a security review or a production migration.
- No write/action procedures, data mutation, navigation, workflow execution, or fully working UAT Preview are implemented in this export.
- The export accepts client-supplied blueprint data; its content must be treated as untrusted and reviewed before execution. It does not establish that the blueprint is an immutable server-approved artifact.
- A dataset must have at least one row/column for schema inference. Mixed column types are not reconciled; the export uses the type of the first observed value.
- Existing Studio SQL masters remain unchanged: these are per-project MockDB objects, not Studio system objects.

## Planned next work
Server-side immutable global acceptance snapshot, exact component release revalidation, deterministic SQL schema/type reconciliation, generated mock CRUD procedures with safe parameter binding, preview bindings, complete application UAT run, and end-to-end SQL Server tests.
