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
