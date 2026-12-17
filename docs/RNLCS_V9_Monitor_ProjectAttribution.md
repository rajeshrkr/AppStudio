# RNLCS V9 — Verified Project Attribution for File-Based Monitoring

## Implemented in this base update
- Gateway execution: after the authenticated caller passes `checkProject`, `executeOperation` assigns `req.monitorProjectId` from the validated project ID. This ensures execution requests appear in `AppMonitor/Project_<ID>/YYYY-MM-DD.log` rather than StudioMonitor, including mapped-operation errors after authorization.
- Development status: after project permission validation, the status route attaches project ID to request monitoring. After screen permission validation, it attaches screen ID where applicable.
- Request logger does not trust unverified `projectId` values in JSON bodies or query parameters. Monitoring is metadata-only and never stores request/response bodies.
- Console remains fatal-only; routine request logs remain on disk and accessible through authorized monitor API.

## Known limitations
- Some other API routes still lack verified project context and remain in StudioMonitor until their handlers are instrumented.
- User-wise filtering relies on authenticated `req.user`; anonymous operations cannot be associated with a user and are not currently executable through the mapped gateway.
- Full SQL Server integration, functional test execution and browser tests are pending.
