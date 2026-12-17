# RNLCS V9 — Database configuration and execution safety

## Bootstrap
Only the Studio database connection (`DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, encryption options) is configured in `.env`. Non-database runtime secrets (JWT, datasource encryption key, AI key encryption key) remain in environment configuration and must not be put in plaintext SQL.

## Project databases
`MobileCode_ProjectSqlConnection` in the Studio database stores each project-specific connection, encrypted with `RNLCS_DATASOURCE_ENCRYPTION_KEY`. Project procedure mappings resolve an active `ConnectionID`. No legacy `GATEWAY_DEV_DB_*` or `GATEWAY_TEST_DB_*` fallback exists. Missing mappings fail closed.

## Procedure testing allowlist
`MobileCode_AllowedTestDatabase` contains permitted isolated database names. All records default to disabled; an Admin must review and enable them using an authorized database administration process. `MobileCode_AllowedTestDatabase_Check_sp` is called by the test service. Do not add production databases to this list. This is a safety gate, not a substitute for least-privilege SQL credentials.

## MockDB
The designated `MobileCode_MockDB` connection must be saved as a project connection with a restricted SQL login. Mock SQL objects must be prefixed `MobileCode_Mock_`. Exported SQL is manually reviewed and executed against MockDB, never the Studio DB.

## Objects and purposes
| Object | Purpose |
| --- | --- |
| `MobileCode_ProjectSqlConnection` | Project-scoped encrypted SQL connection metadata |
| `MobileCode_ProjectSqlObjectMap_ResolveConnectionsp` | Resolve the approved connection for an operation |
| `MobileCode_AllowedTestDatabase` | Admin-maintained list of isolated databases allowed for procedure tests |
| `MobileCode_AllowedTestDatabase_Check_sp` | Server-side allowlist check before procedure test |

## Deployment
Apply the consolidated Studio DB tables and stored procedures, then configure and enable isolated testing databases. Restart backend after changing Studio bootstrap configuration. Existing `GATEWAY_*_DB_*` and `RNLCS_SQL_TEST_DATABASES` environment entries are obsolete. Project mappings must exist before gateway execution.

## Testing still required
Validate with SQL Server: missing mapping denial, encrypted connection retrieval, disabled test database denial, enabled test database execution, project isolation, MockDB restriction, and UI permissions. No live SQL execution was performed in preparing this package.
