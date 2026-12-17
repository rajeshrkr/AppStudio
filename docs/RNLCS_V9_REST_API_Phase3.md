# REST API Integration — Phase 3 backend execution

## Scope
Adds a backend-only, project-scoped execution endpoint:

`POST /api/project-api/:projectId/endpoints/:endpointId/execute`

Authenticated Project Managers and Developers must have project access. Example body:

```json
{"query":{"ou":1},"body":{"status":"open"}}
```

The backend loads the approved active endpoint from `MobileCode_ProjectApiEndpoint_List_sp`; clients cannot supply a URL, method or credentials. GET and DELETE do not accept request bodies. HTTP responses are normalized to `MsgCode` (0 for 2xx, 1 otherwise), `Message`, `StatusCode`, `Data`, `CorrelationId`.

## Security restrictions
- HTTPS only, standard HTTPS port, no embedded credentials, no client-provided URL or method.
- DNS resolved on the backend, all answers checked for restricted addresses, and selected public IP pinned for TLS connection. TLS hostname verification is preserved.
- Redirects rejected, timeout capped at 30 seconds, response capped at 1 MB.
- No arbitrary request headers or authentication secrets accepted in execution payload.
- Existing request monitoring middleware covers the Studio API request; verify detailed file monitor behavior in UAT.

## Limitations and follow-up
- No API authentication configuration yet (public or network-accessible endpoints only).
- No path-variable substitution, JSONPath extraction or schema mapping yet.
- Screen runtime integration and UI test button are not wired in this phase.
- No live external API calls or React browser build performed here.
- Target API error bodies may contain sensitive data; review response exposure before enabling production traffic.
- No database schema change was necessary; Phase 1 registry is reused.

## Test sequence
1. Apply Phase 1 consolidated SQL scripts to Studio development DB.
2. Register an approved public HTTPS JSON endpoint in Project Settings.
3. Sign in as an authorized PM/Developer and call the execution route with endpoint ID.
4. Confirm project isolation, disabled endpoint rejection, private-address denial, redirect denial, timeout and normalized responses.
5. Verify file-based Studio App Monitor records and masking.
