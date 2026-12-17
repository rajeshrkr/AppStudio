# RNLCS V9 — Consolidated Release

## Source
This ZIP is the complete frontend and backend source derived from REST API Phase 6. No incremental package is needed.

## SQL execution order
1. `sql/01_MobileCode_Base_Tables.sql`
2. `sql/02_MobileCode_Base_StoredProcedures.sql`
3. `sql/03_MobileCode_Base_ComponentSeed.sql`

The stored-procedure script includes dependent views and functions. Run only in development after backup and review. Component seed requires an Admin user.

## Verification scope
Packaging and archive checks do not establish successful SQL Server execution, React compilation, or live REST API functionality. These require development-environment UAT.

## Documentation
The `docs/` directory contains technical Markdown guides. REST API and Visual SP Builder documentation is consolidated by feature.
