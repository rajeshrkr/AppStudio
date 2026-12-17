# MobileAppStudio — execution modes: Direct SP Call, API Call, Generic API

Project Manager > Project > **Execution Mode** chooses how the app's stored-procedure calls reach the data. Screens, data sources and actions are the same in every mode; only the route changes. All three modes stay available, per project.

| Mode | How a stored-procedure data source runs |
|---|---|
| **Direct SP Call** (default) | The Studio gateway runs the project's allowed procedure on the project SQL connection (as before). |
| **API Call** | Screens use the REST API endpoints approved in Data > REST API Endpoints (as before). |
| **Generic API** | The same procedure call is sent to the company's single generic API: procedure name + parameters; the reply is turned into result sets, return value and output parameters. |

## Generic API settings

- **Addresses:** Development (used by Preview), Simulation / Testing, Live / Production (https only).
- **Request:** HTTP method (POST / PUT), procedure name field, with or without schema (`dbo.Name`), parameters field, parameters as an object (`{ "Name": value }`) or a list (`[{ "name": "@Name", "value": ... }]`, field names configurable), names with or without `@`, fixed fields sent with every call (e.g. `{"appCode":"MOBILE"}`). An example request body is shown live.
- **Response:** result sets path (`$.resultSets`, `$.data`, ...; accepts a row list, a list of lists, a list of `{ rows }` or `{ Table: [...], Table1: [...] }`), rows field, return value path, output parameters path, message path, optional success flag (`$.success = true`). HTTP errors and a false success flag show the API's message.
- **Sign-in (kept on the server):** None, API key header, Bearer token or Basic. The secret is encrypted (AES-256-GCM, `RNLCS_DATASOURCE_ENCRYPTION_KEY`) and never returned to the browser or put in an app. Fields not sent on save keep their saved values.
- **Test call:** runs one allowed procedure on a chosen environment and shows exactly what screens will receive.

Screens read Generic API results like Direct SP results: result set rows, `$.returnValue`, `$.outputParameters`; **Call & check result** still checks `MsgCode` / `MsgDesc` (or the return value through its code path).

## Where Generic API calls go

- **Design time vs run time:** designing a screen (Test SP in the SP Workspace, Detail from procedure, Dropdown options) always runs the procedure **directly** on the development database with rollback, in every mode — it needs the project SQL connection and `RNLCS_ENABLE_SQL_TEST=true`. Only the run-time call differs by mode: **Preview** (allowed-procedure execute route) and **generated apps** (gateway) call the Generic API's Development / Testing / Production address (always confirmed; the API cannot roll back).
- **Generated app:** unchanged app code. Its gateway call (`connectionId:schema.procedure`) is accepted by the gateway, checked against the project's allowed procedures, and forwarded with the server-side credentials. Every call is written to the gateway audit log (parameter names only, never values).
- Only procedures on the project's **allowed list** can be called; the URL comes only from the saved settings.

## Server settings

| Variable | Purpose |
|---|---|
| `RNLCS_GENERIC_API_ALLOWED_HOSTS` | Comma-separated host names / IPs of internal Generic APIs (intranet, private addresses, `http://`). Public `https://` hosts do not need it. |
| `RNLCS_GENERIC_API_TIMEOUT_SECONDS` | Call time limit (5–60, default 30). |
| `RNLCS_DATASOURCE_ENCRYPTION_KEY` | Encrypts the Generic API secret (at least 32 characters). |

Limits: no redirects, request up to 8 MB, reply up to 4 MB, 1000 rows per result set, 20 result sets, 50 parameters (text, number, true / false or empty).

## Database

`sql/01_MobileCode_Base_Tables.sql` creates `MobileCode_ProjectExecutionMode` when missing and adds the Generic API columns (`ContractJson`, `AuthType`, `AuthHeaderName`, `UsernameEncrypted`, `SecretEncrypted`); `sql/02_MobileCode_Base_StoredProcedures.sql` adds `MobileCode_ProjectExecutionMode_Get_sp` (no secrets), `_GetSecret_sp` (backend adapter only) and `_Save_sp`. The Execution Mode routes no longer use inline SQL. `sql/06_MobileCode_ProjectExecutionMode.sql` is still safe to run on older installs.

## Known limits

- **Installed apps:** the gateway still requires a signed-in Studio identity for project procedures (see `docs/MOBILE_APP_RUNTIME_UAT.md`); this applies to Direct SP and Generic API alike. App user sign-in for the gateway is the next step.
- Parameter discovery for "Form / Details from stored procedure" still reads the project SQL connection.
- Dates are sent as text, as the screens hold them; agree the format with the API owner.
