# RNLCS V9 — Functional Test Reopening and Build Enforcement

## Functional testing
`MobileCode_FunctionalTest_Save_sp` requires an assigned Project Manager. Every PASS/FAIL is persisted. A FAIL reopens the screen to `DEVELOPMENT_STARTED` and records a status-history entry. If the overall application was `APPLICATION_COMPLETED` or `DEVELOPMENT_COMPLETED`, it is reopened as well. Both changes occur in the same SQL transaction.

## Complete-app build eligibility
`MobileCode_BuildRequest_Create_sp` now enforces eligibility **inside SQL**, not only in the UI: assigned PM, application completed, at least one active screen, all active screens completed, latest functional test PASS for each, and no other active build request. A failed check throws a business error and creates no build request.

## Source of truth
Updated both the consolidated master SQL and the matching modular scripts (`database/sps/100_MobileCode_Roles.sql`, `340_MobileCode_DevelopmentStatus_sp.sql`). Run only one SQL installation approach; do not run both sets redundantly.

## Testing required
SQL Server execution, concurrent build submissions, screen reopening, PM permissions, and frontend UX remain to be tested. Existing issued build requests are not automatically canceled by a later failed test; the build-start path should also revalidate eligibility before generating a build.
