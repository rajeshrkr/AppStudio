# RNLCS V9 — Application environments and SQL-backed diagnostics

## Deployment

Studio is deployed once. Its primary Studio metadata SQL connection remains in the backend configuration. Each project can maintain Development, Simulation, and Live environment profiles. These are **metadata labels**, not new SQL connection credentials; continue using the existing Project SQL Connection and approved REST endpoint registry for actual data-source routing. Environment-specific database routing, mobile instrumentation, and an independent public ingestion service are **not yet wired up**.

## SQL installation

Use the existing three consolidated base scripts, in order:

1. `sql/01_MobileCode_Base_Tables.sql`
2. `sql/02_MobileCode_Base_StoredProcedures.sql`
3. `sql/03_MobileCode_Base_ComponentSeed.sql`

The first two now include environment profile metadata and SQL-backed diagnostic event storage, indexed by project/environment/time and trace ID. Apply against a backed-up Studio database and review in staging first. No new incremental SQL scripts are required. Existing file-based `/api/monitor` logging remains unchanged.

## Authenticated Studio diagnostic APIs

All require an existing Studio login and project access:

- `GET /api/diagnostics/projects/:projectId/environments`
- `PUT /api/diagnostics/projects/:projectId/environments/:environment` (Project Manager only; body `{ "displayName": "Development", "isActive": true }`)
- `POST /api/diagnostics/projects/:projectId/events` (body `{ "environment": "Development", "events": [{"eventType":"screen.load","severity":"Info","durationMs":120,"traceId":"..."}] }`)
- `GET /api/diagnostics/projects/:projectId/events?environment=Development&limit=100&traceId=...`
- `GET /api/diagnostics/projects/:projectId/summary?environment=Simulation` (Admin/Project Manager)

Events accept a strict metadata allowlist. No raw request bodies, access tokens, passwords, or SQL text are persisted. Each batch is limited to 100 events. Event UUIDs are used for deduplication. The ingestion path currently uses **authenticated Studio user identity**, and therefore is NOT suitable as a public mobile ingestion endpoint. Do not embed Studio user tokens in APKs.

## Remaining integration before production

1. PM UI to map each environment to approved SQL connections and allowed REST endpoint IDs, including separate secrets for each environment.
2. Generated mobile runtime adapter with mobile-safe authentication and asynchronous batching to an independent ingestion service; native CPU/memory measurement requires compatible platform instrumentation.
3. Instrument gateway SP execution and REST proxy with a common trace ID and measure SQL/network/renderer durations separately.
4. Build release promotion and immutable environment/build snapshots; restrict Live write operations.
5. Central monitoring portal, retention jobs, rate limits, durable queue, and alerting.

The current implementation is an initial SQL-backed Studio diagnostics foundation, **not** a completed end-to-end mobile runtime monitoring system. No live SQL Server or frontend integration tests were run in this environment.
