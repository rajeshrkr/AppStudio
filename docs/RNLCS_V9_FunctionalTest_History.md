# RNLCS V9 — Functional Test History Integration

## Scope
The existing Development Status page now shows a chronological functional test history (newest first) in addition to status history. Each row displays Test ID, Screen, PASS/FAIL, remarks, tester and UTC timestamp. The UI respects the project/screen visibility enforced by SQL.

## SQL object
`MobileCode_DevelopmentStatus_Get_sp` now returns **five** result sets in order: (1) application summary, (2) authorized screens, (3) authorized status history, (4) status master, (5) authorized functional test history. No new tables or migrations are required beyond applying the updated procedure.

## API
`GET /api/development-status/:projectId` now includes `tests` (the fifth result set). The endpoint uses authenticated project access and SQL role filtering. No test result editing/deletion is exposed.

## Manual acceptance tests (SQL Server required)
1. PM records PASS and FAIL; history lists both, newest first.
2. FAIL reopens screen and application as appropriate; status history shows transitions.
3. Developer sees test records only for assigned screens.
4. Developer cannot submit test results (SQL rejects).
5. PM cannot read other projects' test history.
6. Application cannot be marked completed unless all screens are completed with latest PASS.
7. Build creation and start revalidate eligibility.

## Operational limitations
No SQL Server was available in the build environment; run the acceptance tests on an isolated development database before deployment. The app-wide AI MockDB UAT generation and preview workflow remains incomplete; do not treat this as a production release.
