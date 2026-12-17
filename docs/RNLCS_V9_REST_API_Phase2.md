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
