# RNLCS V9 — Development status module

## Purpose
Track project-level and screen-level lifecycle separately from the pre-existing `Draft/Active/Inactive` publication status. The latter is not changed by this module.

## Database objects

| Object | Purpose |
|---|---|
| MobileCode_DevelopmentStatusMaster | Valid lifecycle statuses and display sequence |
| MobileCode_ScreenDevelopmentStatus | Current screen status and optimistic revision |
| MobileCode_ProjectDevelopmentStatus | Current application status and optimistic revision |
| MobileCode_DevelopmentStatusHistory | Immutable history with remarks and user ID |
| MobileCode_FunctionalTestResult | PASS/FAIL functional test records per screen |
| MobileCode_DevelopmentStatus_Get_sp | Status dashboard, screens, history, master list |
| MobileCode_DevelopmentStatus_Update_sp | Role-checked, transition-checked, transactional status update |
| MobileCode_FunctionalTest_Save_sp | PM-only test recording |
| MobileCode_Project_BuildEligibility_sp | Read-only complete-app eligibility |

## Permissions
- Project Manager: update project and project screens; record functional tests; approve screen completion.
- Developer: update only assigned screens, excluding final completion.
- Admin: read access; no lifecycle edits.

## Business rules
- Mandatory remarks; revision conflict check; adjacent forward/back transitions only.
- Latest functional test must be PASS before a screen can be completed.
- All screens must be complete with latest PASS results before Application Completed.
- Build eligibility procedure requires Application Completed and all screens complete with PASS.
- Actual build-request creation must call eligibility before accepting a new request; existing build request procedure is not yet wired to this new guard.
- Functional testing results are append-only; FAIL after completion should trigger reopening in a future refinement.

## APIs
GET `/api/development-status/:projectId`
POST `/api/development-status/:projectId/status`
POST `/api/development-status/:projectId/tests`
GET `/api/development-status/:projectId/build-eligibility`

## Deployment
Run consolidated tables then procedures, after existing Studio schema. Do not run generated mock-app SQL against Studio database. No live SQL Server test performed.

## Known gaps
- Existing build-request creation API/SP has not yet been connected to the new eligibility procedure.
- Functional test history is recorded but not yet displayed in the UI.
- A failed test after prior completion does not automatically reopen the screen.
- No live SQL Server test, frontend bundle build, or browser test was possible in this environment.
