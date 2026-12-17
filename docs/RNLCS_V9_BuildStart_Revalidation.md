# Build-start eligibility revalidation

The Admin build endpoint calls `MobileCode_BuildRequest_Start_sp` before exporting any project. This procedure now rechecks the application status, presence and completion of all non-deleted screens, and the latest functional-test result of each screen. If any condition fails, it raises error 51042 and leaves the build request in Approved status.

The request row is locked while validating and changing to Building. A previously approved build cannot start if the project has since been reopened or a test has failed. The procedure returns `ProjectID` only after success.

## SQL deployment

Run the consolidated `sql/02_MobileCode_Base_StoredProcedures.sql` against the Studio database, or update only `database/sps/100_MobileCode_Roles.sql` in an existing deployment. Do not run both unless desired. No schema change is required.

## Acceptance tests (not yet executed)

1. Approved request, completed application, all screens complete, latest tests PASS: starts.
2. Approved request with reopened project: error 51042, request remains Approved.
3. Approved request with reopened screen: error 51042.
4. Approved request with latest test FAIL after earlier PASS: error 51042.
5. Approved request with no active screens: error 51042.
6. Already Building or Rejected request: error 50409.
7. Concurrent attempts to start the same request: at most one succeeds.

This is a SQL enforcement improvement, not an end-to-end tested build system.
