# RNLCS V9 — Secure File-Based Monitoring

## Architecture
Backend writes daily JSONL files under `RNLCS_LOG_DIR` (default `backend-adjacent logs/`). `StudioMonitor/YYYY-MM-DD.log` and `AppMonitor/Project_<ID>/YYYY-MM-DD.log`. Files are not served statically.

## APIs
`GET /api/monitor?kind=studio|app&projectId=<integer>&date=YYYY-MM-DD&userId=<integer>&status=success|error`. Requires JWT. Studio monitor is Admin only. App monitor uses existing `MobileCode_Access_Project_sp` project permission check; Developers are restricted to their own logged activity.

## Console policy
Routine HTTP requests do not go to stdout/stderr. Fatal backend crashes use stderr. Detailed request metadata goes to files. No request/response bodies, credentials, tokens, query strings or stack traces are stored.

## Settings
`RNLCS_LOG_DIR`, `RNLCS_LOG_MAX_MB` (default 50), `RNLCS_LOG_RETENTION_DAYS` (default 30). Rotation is daily and size-based. `cleanup()` is available for an external daily maintenance job; automatic cleanup scheduling remains pending.

## Limits
The logger can only classify requests whose project ID is known from `/api/projects/:id/...` or `req.monitorProjectId`. Other requests are logged under StudioMonitor. For complete app gateway monitoring, pass a verified project ID to request context. Files are local to a server instance; multi-node deployment requires shared centralized collection. Existing SQL audit tables are not removed.

## Validation
Static syntax checks only. No SQL Server integration or end-to-end UI tests have been run.

## Automatic retention (base update)

On backend startup, the log-retention service deletes date-stamped monitor files older than `RNLCS_LOG_RETENTION_DAYS` (default 30). It repeats this check every 24 hours without printing routine diagnostics to the backend console. Only files matching the strict date-stamped `.log` naming pattern inside configured monitor directories are eligible. The interval is stopped on graceful server shutdown and does not keep the Node.js process alive. File cleanup failures are nonfatal and retried on the next run.

**Operations note:** For multi-instance deployments, local filesystem logs are not a centralized audit store. Configure shared, secured storage or a log aggregation service. Monitor access remains through authenticated Studio APIs; do not expose the log directory through static file hosting.
