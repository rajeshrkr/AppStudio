# REST API Phase 5 — Server-side credentials

- Existing approved project endpoints and REST execution route are retained.
- PM can PUT `/projects/:projectId/endpoints/:endpointId/credential` with `authType` = `Bearer` (`secret`), `ApiKey` (`headerName`, `secret`) or `Basic` (`username`, `secret`); DELETE same URL to revoke. The actual mounted route prefix follows the existing endpoint router.
- Secrets are encrypted with AES-256-GCM using `RNLCS_DATASOURCE_ENCRYPTION_KEY` (minimum 32 characters) and stored in the Studio DB. No credentials are returned in endpoint listings.
- Execute SQL table script before stored procedure script; consolidated masters include both. Credentials are added by the backend only to an approved HTTPS endpoint request. No arbitrary URL or redirects are allowed.
- This phase adds backend support, not a PM credentials form, OAuth token refresh, custom headers beyond a configured API-key header, or production mobile runtime.
- Testing required: configure a test endpoint, add/revoke credentials, confirm authorization and secret redaction, run frontend build, and verify DNS rebinding protections under deployment network policy.

## Phase 6 — PM credential configuration and development test UI

The Project REST API Endpoints page now exposes the existing Phase 5 credential API to Project Managers. Supports Bearer, API Key and Basic authentication, replacing/revoking encrypted secrets without ever reading them back. Each approved endpoint can be tested with a JSON query/body against the backend's Phase 3 execution gateway. Non-GET requests require an explicit confirmation. The result is displayed as a normalized JSON response. This does not authorize arbitrary URLs, does not deploy or modify SQL objects, and does not constitute live API or browser UAT verification. Configure `RNLCS_DATASOURCE_ENCRYPTION_KEY` securely before saving credentials.
