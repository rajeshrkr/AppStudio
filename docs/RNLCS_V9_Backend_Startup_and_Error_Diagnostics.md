# RNLCS V9 — Backend Startup and Error Diagnostics

## Console messages

On `npm run dev`, the backend prints only essential operational status:

- `[RNLCS] Starting backend | environment=development | port=4000`
- `[RNLCS] Studio database connected | database=<Studio DB>`
- `[RNLCS] API running | http://localhost:4000`
- `[RNLCS] Health endpoint | http://localhost:4000/api/health`

On database or listen failure it prints a sanitized failure code and exits with nonzero status. A running API must keep the Node process active. The startup check tests the **Studio** database only; project SQL connections are resolved per project and not connected during startup.

## Studio error diagnostics

HTTP 5xx failures write one sanitized JSON line to `logs/StudioErrors/YYYY-MM-DD.log` (or under `RNLCS_LOG_DIR`). Each entry has correlation ID, route, status, error code, exception class, and driver/SQL numeric codes. No passwords, SP inputs, SQL text, stack traces or raw driver messages are stored. Existing `StudioMonitor` and `AppMonitor` request metadata remain unchanged. Log retention covers `StudioErrors` too.

To investigate a failure, search the `StudioErrors` log by the browser response's correlation ID. A generic `INTERNAL_ERROR` with an exception type or SQL driver code indicates the layer to investigate, but does not by itself prove a root cause.

## Testing

1. `cd backend && npm run dev` and confirm the startup messages.
2. `curl.exe http://localhost:4000/api/health` and confirm `status=ok` and `database=ok`.
3. Reproduce a permitted development-only failing API request and match the correlation ID in `logs/StudioErrors`.
4. Confirm no passwords, request payloads or raw SQL messages are logged.
5. Run `node --check src/server.js` and `node --check src/shared/errors/errorHandler.js`.

**Security:** Only test procedures against an explicitly approved isolated development database. Do not execute SP tests against production systems.
