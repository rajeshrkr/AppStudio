# RNLCS V9 — REST API Integration

Consolidated technical reference for REST API endpoint management, design-time binding, secure execution, authentication and development testing.


---

## Source section: RNLCS_V9_REST_API_Integration_Phase1

# RNLCS V9 REST API Integration — Phase 1

This release adds a Project Manager-only, project-scoped REST/JSON endpoint registry. The SQL metadata table and stored procedures are included in both modular scripts and consolidated master SQL files.

## Scope delivered
- Project selector, endpoint registration/list/disable UI
- Authenticated backend routes `/api/project-api/:projectId/endpoints` (GET/POST) and `/:endpointId` (DELETE)
- Project access checks and server-side input validation
- HTTPS public-hostname configuration guard (configuration-time only)
- No credentials or secrets in endpoint records

## Not yet implemented
- HTTP execution gateway, API authentication, credential encryption, DNS/IP verification and redirect blocking at execution time
- Action Designer API selection, request/response mapping, API test and runtime preview
- API calls from generated React Native applications

**Security:** Do not use saved endpoints for execution until a server-side allowlisted HTTP gateway implements DNS resolution checks, network egress restrictions, redirect denial, timeout and response-size limits, secure secret storage and monitor redaction. Config-time hostname checks alone are not sufficient SSRF protection.

## Installation
Run the consolidated tables master before the consolidated procedures master in a development Studio DB. Existing project permissions apply. No mock DB changes.


---

## Source section: RNLCS_V9_REST_API_Phase2

# REST API Phase 2 — Approved endpoint binding in Screen Designer

The Screen Designer's Data tab now retrieves active project-approved REST endpoints from `GET /project-api/:projectId/endpoints` and requires selection of one of these records for REST data sources. Selection persists `endpointId` together with the approved HTTP method and relative path in the screen design JSON. Method and path are read-only in the designer. Changing endpoints clears input/output mappings to avoid accidentally reusing incompatible bindings. Disabled endpoints are visibly flagged on subsequent edits.

The Action Designer already supports `CallDataSource` for REST or stored procedures. It now labels mapped REST sources distinctly.

**Security and deployment status:** This is design-time wiring only. Do not assume that saving an `endpointId` authorizes runtime HTTP calls. A future backend gateway must re-check project access, endpoint activation, method/path, DNS/IP resolution, redirect policy, authentication and response limits on every execution. No REST execution endpoint or external API call is added here. Existing REST runtime paths, if any, must be reviewed before enabling them for production.

## Acceptance checks

1. Register an approved endpoint as Project Manager under Data → REST API Endpoints.
2. Open a project screen in Screen Designer → Data → REST endpoint.
3. Select the approved endpoint. Verify the HTTP method/path are locked and input/output mapping remains editable.
4. Add a workflow `CallDataSource` and select this data source.
5. Save and reopen the screen; verify the `endpointId` is preserved.
6. Disable the endpoint and reopen the screen; the designer must warn that it is no longer approved.

This phase does not implement API authentication, HTTP execution, response normalization, or live API testing.


---

## Source section: RNLCS_V9_REST_API_Phase3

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


---

## Source section: RNLCS_V9_REST_API_Phase4

# REST API Phase 4 — Development Preview Wiring

- Studio Preview uses the project-approved REST endpoint ID and `/project-api/:projectId/endpoints/:endpointId/execute`.
- Re-fetches approved endpoint metadata before execution and rejects stale method/path mappings.
- Does not use the legacy arbitrary-path preview relay.
- Development environment only; POST/PUT/PATCH/DELETE require explicit confirmation.
- Input bindings are resolved from screen context; GET/DELETE map to query parameters, POST/PUT/PATCH to JSON body.
- Returns normalized gateway `Data` to existing JSONPath output mapping; `MsgCode=1` follows error handling.
- Endpoint credentials, custom headers, path variables and production app runtime are **not** implemented.
- Existing stored procedure preview logic is preserved.
- Browser testing and live API UAT remain pending.


---

## Source section: RNLCS_V9_REST_API_Phase5

# REST API Phase 5 — Server-side credentials

- Existing approved project endpoints and REST execution route are retained.
- PM can PUT `/projects/:projectId/endpoints/:endpointId/credential` with `authType` = `Bearer` (`secret`), `ApiKey` (`headerName`, `secret`) or `Basic` (`username`, `secret`); DELETE same URL to revoke. The actual mounted route prefix follows the existing endpoint router.
- Secrets are encrypted with AES-256-GCM using `RNLCS_DATASOURCE_ENCRYPTION_KEY` (minimum 32 characters) and stored in the Studio DB. No credentials are returned in endpoint listings.
- Execute SQL table script before stored procedure script; consolidated masters include both. Credentials are added by the backend only to an approved HTTPS endpoint request. No arbitrary URL or redirects are allowed.
- This phase adds backend support, not a PM credentials form, OAuth token refresh, custom headers beyond a configured API-key header, or production mobile runtime.
- Testing required: configure a test endpoint, add/revoke credentials, confirm authorization and secret redaction, run frontend build, and verify DNS rebinding protections under deployment network policy.

## Phase 6 — PM credential configuration and development test UI

The Project REST API Endpoints page now exposes the existing Phase 5 credential API to Project Managers. Supports Bearer, API Key and Basic authentication, replacing/revoking encrypted secrets without ever reading them back. Each approved endpoint can be tested with a JSON query/body against the backend's Phase 3 execution gateway. Non-GET requests require an explicit confirmation. The result is displayed as a normalized JSON response. This does not authorize arbitrary URLs, does not deploy or modify SQL objects, and does not constitute live API or browser UAT verification. Configure `RNLCS_DATASOURCE_ENCRYPTION_KEY` securely before saving credentials.
