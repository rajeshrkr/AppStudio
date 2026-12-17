# Certificate Approval Demo — test project

An approval app built with the Studio, modelled on the "Approval Details" mobile screen
(certificate card, Reject Reason, **AUTHORIZE** / **Return**). All data comes from one SQL script.

- **Approver Sign In:** approver ID + password → stored procedure check → opens Pending Approvals for that approver.
- **Pending Approvals:** List / Card List of the approver's pending certificates (status badge, week). Tap a card → details. The list reloads every time the screen comes back into view.
- **Approval Details:** certificate number and frequency, location, type, work centre, week, raised by,
  approver, period and work status, each with an icon in two columns. Under them:
  - **Documents** icon: a popup with the attached documents (List / Card List).
  - **Approval trail** icon: a popup with Raised → Verified → Pending authorization (Workflow / Timeline).
  - **Reject Reason:** needed only for Return.
  - **AUTHORIZE:** asks for confirmation → stored procedure → toast → back to the list. The call, the MsgCode check and the messages are one "Call & check result" step (Increment 75).
  - **Return:** checks the reason → asks for confirmation → stored procedure → toast → back to the list.

## Files

| File | Purpose |
|---|---|
| `sql/ApprovalDemo_StudioProject.sql` | **The app itself, for the Studio database:** project, app settings, PM / Developer, library version, SQL connection, allowed procedures, 3 screens and their designs (components, data sources, actions). |
| `sql/ApprovalDemo.sql` | **The business data, for the business database:** 4 tables, sample data (3 approvers, 7 certificates, documents, trail) and 7 stored procedures. |
| `designs/*.design.json` | The three screen designs (components, data sources, actions) as readable JSON, with placeholders for database IDs. |
| `build-studio-sql.js` | Regenerates `ApprovalDemo_StudioProject.sql` and `designs/` from `approvalDemoDesigns.js`. |
| `setup-approval-demo.js` | Creates the project in a running Studio through its REST API: project, PM and Developer, app settings, SQL connection, allowed procedures, 3 screens and their designs. |
| `approvalDemoDesigns.js` | The three screen designs (components, data sources, actions). |
| `mock/approvalDemoMock.js` | The same procedures in JavaScript (same rules, columns and messages), to run without SQL Server. |
| `screenshots/` | The test run in Studio Preview. |

### Stored procedures (schema dbo)

| Procedure | Parameters | Returns |
|---|---|---|
| `MobileCodeSample_Approver_Login_sp` | ApproverCode, Password | MsgCode, MsgDesc, ApproverCode, ApproverName |
| `MobileCodeSample_Cert_PendingList_sp` | ApproverCode | CertID, CertTitle, SubTitle, RaisedByText, WeekYear, ApprovalStatus |
| `MobileCodeSample_Cert_Get_sp` | CertID, ApproverCode | CertTitle, Location, CertType, WorkCentre, WeekYear, RaisedBy, ApproverText, PeriodText, WorkStatus, ApprovalStatus |
| `MobileCodeSample_Cert_Documents_sp` | CertID | DocumentID, DocName, DocInfo, UploadedText, UploadedOn |
| `MobileCodeSample_Cert_Trail_sp` | CertID | StepNo, ActorName, StepStatus, ActionTime |
| `MobileCodeSample_Cert_Authorize_sp` | CertID, ApproverCode, Remarks (optional) | MsgCode, MsgDesc |
| `MobileCodeSample_Cert_Return_sp` | CertID, ApproverCode, Reason | MsgCode, MsgDesc |

MsgCode 0 = success, 1 = business rule, 2 = unexpected error; MsgDesc is shown to the user as is.
Parameters are NVARCHAR / INT only, because those are the types the Studio SQL test runner accepts.

## Run it with SQL only (no setup script)

1. **Business database** (isolated development database): run `sql/ApprovalDemo.sql`.
2. **Studio database:** run `database/release/RNLCS_Increment75_03_ComponentSeed.sql`, if not already done. Publish a component library version that includes List / Card List.
3. **Studio database:** open `sql/ApprovalDemo_StudioProject.sql`, set the values at the top (project name, `pm` / `developer` user names, business server / database / login), and run it. Everything runs in one transaction. It checks the users, the library version and the project name first, and creates nothing if any check fails.
4. **SQL password:** the backend encrypts it, so the script cannot write it. Choose one:
   - Set `@CopyPasswordFromConnectionID` to an existing connection that uses the same login.
   - After running, open **Projects → Certificate Approval Demo → App Settings → SQL connections**, edit "Approval Demo DB", type the password and Save.
5. Backend environment and Preview: as in steps 2 and 5 below.

What the Studio script creates:

| Screen | Route | Components | Data sources (stored procedures) | Actions |
|---|---|---|---|---|
| Approver Sign In (start) | `login` | title, Approver ID, Password, Sign in | Approver_Login | Sign in: validate → call → MsgCode check → open Pending Approvals |
| Pending Approvals | `approvals` | heading, hint, Card List, Sign out | Cert_PendingList → card rows | Load list (on focus), Open certificate (card tap → details), Sign out |
| Approval Details | `approval-details` | certificate card (title, 8 icon fields in 2 columns, Documents / Trail icons), Reject Reason, AUTHORIZE / Return, 2 popups | Cert_Get → fields; Cert_Documents; Cert_Trail; Cert_Authorize; Cert_Return | Load certificate, Authorize, Return, Show documents, Show approval trail |

## Run it with the setup script (REST API)

1. **SQL (isolated development database only):** run `sql/ApprovalDemo.sql`. Needs SQL Server 2016 SP1 or later. The script can be re-run.
2. **Backend environment:**
   - `RNLCS_ENABLE_SQL_TEST=true`
   - `RNLCS_SQL_TEST_DATABASES=<that database>`
   - `RNLCS_DATASOURCE_ENCRYPTION_KEY=<64 hex>`
3. **Component library:** the screens use Text, TextBox, Button, Container, Columns, Divider, Icon,
   DisplayField, Modal, Workflow / Timeline and List / Card List. List / Card List comes from Increment 74
   (`database/release/RNLCS_Increment75_03_ComponentSeed.sql`). It must be Published and in the project's library version.
4. **Create the project** (Studio running; users `admin`, `pm` and `developer` exist):
   ```
   set DEMO_SQL_SERVER=localhost
   set DEMO_SQL_DATABASE=ApprovalDemoDev
   set DEMO_SQL_USER=demo_user
   set DEMO_SQL_PASSWORD=********
   set DEMO_SQL_TRUST_CERT=true
   node test-projects/approval-demo/setup-approval-demo.js
   ```
   - On Linux or macOS, use `export` instead of `set`.
   - The other variables are the same as for the Employee Demo (`STUDIO_URL`, the user names and passwords, `DEMO_SQL_PORT`, `DEMO_SQL_SCHEMA`).
5. **Preview:** sign in as the Project Manager or the Developer, open **Projects → Certificate Approval Demo → Preview**, and set Data to **Development**.

## Test cases

| # | Input | Expected |
|---|---|---|
| 1 | Sign in with both fields empty | "Approver ID is required." / "Password is required." plus the toast "Please fill in the highlighted fields." |
| 2 | `M01625` / `wrong` | Alert "Sign in failed — Invalid approver ID or password." |
| 3 | `M09999` / `Approve@123` | Alert "Your approver account is disabled." |
| 4 | `M01625` / `Approve@123` | 4 pending certificates (ALACERT/00850, 00849, 00851, TUTCERT/00112). The authorized ALACERT/00845 is not listed. |
| 5 | `M02210` / `Approve@123` | 2 pending certificates (MDUCERT/00033, 00034). |
| 6 | Tap ALACERT/00850/2023 (WEEKLY) | ALA, EXTERNAL, SRPC, 53 - 2023, NAGAVARA THARAJAN D, MUTHUSAMY P (M01625), 2023-12-31 - 2023-12-31, COMPLETED. |
| 7 | Documents icon | 3 documents (PDF 245 KB, JPG 1.8 MB, XLSX 64 KB). ALACERT/00851 has 1. |
| 8 | Approval trail icon | Raised → Verified → Pending authorization, with names and times. |
| 9 | Return with an empty reason | "Enter the reject reason before returning this certificate." under the field, plus a toast. The server is not called. |
| 10 | Reason "abc" | "Reject Reason needs at least 5 characters." |
| 11 | Reason given → Return → confirm | Toast "ALACERT/00850/2023 returned to the originator." and back to the list. |
| 12 | AUTHORIZE → confirm | Toast "ALACERT/00849/2023 authorized." and back to the list. |
| 13 | AUTHORIZE → Cancel | Nothing happens. |

The server also refuses a certificate that belongs to another approver, or one that is no longer PENDING.

## Known limits (existing platform behaviour, same as the Employee Demo)

- **Actions are rolled back in Preview.** Preview runs project-allowed procedures through the development SQL
  test runner, which uses a rollback transaction. AUTHORIZE / Return report success, but the certificate stays
  PENDING, so it is still in the list. With the procedures run directly in SQL Server, the change is kept.
- **Expo export is blocked for this project.** The generator only accepts registered gateway operations, not
  project-allowed procedures (`ConnectionID:Schema.Procedure`), so the export check reports
  "Gateway operation … is not registered".
