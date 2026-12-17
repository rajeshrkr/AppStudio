# Administrator-controlled logging policy

Per project and environment, Administrator sets `Deep`, `Standard`, or `Production` using `PUT /api/diagnostics/projects/:projectId/log-policy/:environment`. `GET` returns effective mode.

Body example: `{ "logMode": "Deep", "expiresOn": "2026-11-09T12:00:00Z", "reason": "Investigate slow checkout" }`. Omit `expiresOn` for persistent mode. The mode is independent of environment name; a temporary override automatically resolves back to the previous effective mode. Every change is audited in SQL Server.

`Deep`: all validated telemetry. `Standard`: warnings/errors and timed/resource events. `Production`: errors/critical and operations >=2000 ms. These are initial collection policies and can be refined. No sensitive payload capture is permitted.

Apply SQL installation scripts 01 and 02 before deploying backend. Existing Studio file request logs are not yet governed by this SQL policy; this implementation controls the SQL diagnostic ingestion endpoint. The generated mobile runtime and UI require separate integration.
