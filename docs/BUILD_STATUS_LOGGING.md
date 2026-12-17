# Independent build status and generation logs

## Existing installation
1. Back up Studio DB and application.
2. Run `sql/05_MobileCode_BuildStatus_Logging_Migration.sql` in SSMS against the Studio DB. Do not rerun old 04 migration afterward.
3. Deploy updated backend and Studio frontend, restart both.
4. Verify Admin Build Requests shows separate approval/build statuses and View Logs.
5. For failed approved request #8, click Rebuild ZIP and inspect attempt logs.

## New installation
Run base SQL files in numeric order (01 tables, 02 stored procedures, 03 component seed). The 02 script includes idempotent build-status migration definitions.

## Semantics
- ApprovalStatus: Pending, Approved, Rejected; only Admin reviews.
- BuildStatus: NotStarted, Building, Completed, Failed; only build pipeline updates.
- Old Status is retained as legacy approval-compatible field for existing consumers, and is no longer used for build lifecycle.
- Build attempts are append-only records, with per-attempt step logs.
- Existing failed requests migrate to Approved + Failed; historical attempt logs not previously captured cannot be reconstructed.
- Validation failures occurring before Start_sp creates an attempt are not logged as an attempt.
- This records ZIP generation, not Windows APK compilation.

## Validation
Backend syntax checked. SQL execution on a real SQL Server and end-to-end browser testing still required.
