# RNLCS V9 — Mock SQL CRUD export and isolated UAT review

## Purpose
The Project Manager reviews an AI-generated native Studio blueprint and globally accepts it before exporting MockDB scripts. This update extends the exporter from read-only list procedures to parameterized mock Create, Update, Delete and List procedures for each dataset. It also provides an isolated, in-browser mock preview of screens, proposed navigation, and editable sample rows.

## Generated SQL objects
For each dataset `D` of project `P`, the exporter generates:
- `MobileCode_Mock_P_D` — table with `MockRowID` identity key and columns inferred from sample rows.
- `MobileCode_Mock_P_D_List_sp` — returns `MsgCode` result set and dataset rows.
- `MobileCode_Mock_P_D_Create_sp` — parameterized insert, returns `MsgCode`, `Msg`, `MockRowID`.
- `MobileCode_Mock_P_D_Update_sp` — parameterized update by `MockRowID`, returns `MsgCode`, `Msg`.
- `MobileCode_Mock_P_D_Delete_sp` — delete by `MockRowID`, returns `MsgCode`, `Msg`.

`MsgCode=0` indicates success, `MsgCode=1` indicates a missing row. Object names are sanitized and duplicate dataset names rejected. The exporter NEVER executes the SQL. The PM must review scripts and run them against the isolated MockDB only. The exported manifest lists generated names and `mockCrudProcedures=true`.

## Preview scope
The AI Designer now offers a session-local mock preview with screen navigation, proposed role filtering, add/edit/remove mock rows, and Reset Preview. It does not call the generated SQL procedures, persist changes, enforce actual mobile runtime behavior, or execute AI-generated actions. Role filtering is a demonstration, not an authorization boundary. A complete database-backed UAT preview with bound events and workflows is still pending.

## Security and limits
The server requires project access, Admin-enabled PM AI permission, global acceptance and matching component release before export. Never connect this export endpoint to production SQL. Review generated SQL before execution. Real permissions are enforced by Studio APIs, not by the client-side preview.

## Verification performed
Backend exporter syntax check and smoke test with string, number and boolean mock fields. Frontend bundle and SQL Server execution remain untested.
