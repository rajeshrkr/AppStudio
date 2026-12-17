# Employee Demo — test project

A small project built with the Studio to test end to end with mock data:

- **Login** screen: User ID + Password → stored procedure check → opens Employee.
- **Employee** screen: Name, Monthly salary, Department combo (loaded from SQL) → Save → stored procedure validates and saves.
- **Error messages**: field-level messages before calling the server, server messages (MsgCode / MsgDesc) in an alert, and a "cannot reach the server" message when a call fails.

## Files

| File | Purpose |
|---|---|
| `sql/01_EmployeeDemo_Tables.sql` | Tables and mock data (3 users, 6 departments, 1 employee). |
| `sql/02_EmployeeDemo_StoredProcedures.sql` | `MobileCodeSample_EmpUser_Login_sp`, `MobileCodeSample_Department_List_sp`, `MobileCodeSample_Employee_Save_sp`. |
| `setup-employee-demo.js` | Creates the project in a running Studio through its REST API: project, Project Manager and Developer assignment, app settings, SQL connection, allowed procedures, 2 screens and their designs. |
| `employeeDemoDesigns.js` | The two screen designs (components, data sources, actions). |
| `mock/employeeDemoMock.js` | The same 3 procedures in JavaScript (same rules and messages), for running without SQL Server. |
| `screenshots/` | The test run in Studio Preview. |

## Run it

1. **SQL (isolated development database only).** Run `sql/01…` and then `sql/02…`. They need SQL Server 2016 SP1 or later (`CREATE OR ALTER`).
2. **Backend environment:**
   - `RNLCS_ENABLE_SQL_TEST=true`
   - `RNLCS_SQL_TEST_DATABASES=<that database>`
   - `RNLCS_DATASOURCE_ENCRYPTION_KEY=<64 hex>`
3. **Create the project** (Studio running, users `admin`, `pm` and `developer` exist):
   ```
   set DEMO_SQL_SERVER=localhost
   set DEMO_SQL_DATABASE=EmployeeDemoDev
   set DEMO_SQL_USER=demo_user
   set DEMO_SQL_PASSWORD=********
   set DEMO_SQL_TRUST_CERT=true
   node test-projects/employee-demo/setup-employee-demo.js
   ```
   - On Linux or macOS, use `export` instead of `set`.
   - Other variables: `STUDIO_URL`, `ADMIN_USER` / `ADMIN_PASSWORD`, `PM_USER` / `PM_PASSWORD`, `DEV_USER` / `DEV_PASSWORD`, `DEMO_SQL_PORT`, `DEMO_SQL_SCHEMA`.
   - Without `DEMO_SQL_SERVER`, the script uses the project's first saved connection.
4. **Preview:** sign in as the Project Manager or the Developer and open **Projects → Employee Demo → Preview**, with Data set to **Development**.

## Test cases

| # | Input | Expected |
|---|---|---|
| 1 | Sign in with both fields empty | "User ID is required." / "Password is required." under the fields, plus the toast "Please fill in the highlighted fields." |
| 2 | `test` / `wrong` | Alert "Sign in failed — Invalid user ID or password." |
| 3 | `blocked` / `Blocked@123` | Alert "Your account is disabled. Contact the administrator." |
| 4 | `test` / `Test@123` (or `admin` / `Admin@123`) | Employee screen opens and replaces Login. The Department list loads 5 active departments. |
| 5 | Save with everything empty | "Employee name is required.", "Monthly salary is required.", "Department is required." |
| 6 | Salary `0` | "Monthly salary must be at least 1." (checked before calling the server) |
| 7 | Name `R2D2`, salary 50000, Finance | Server alert "Employee not saved — Employee name cannot contain digits." |
| 8 | `Ravi Kumar`, Information Technology | Server alert "An employee named "Ravi Kumar" already exists in Information Technology." |
| 9 | `Priya Sharma`, 50000, Information Technology | Toast "Employee "Priya Sharma" saved in Information Technology (ID 102)." The form clears. |
| 10 | Stop SQL Server, then Save | Alert "Cannot reach the server", with the backend's error text. |

The server also checks salary format and range, inactive or unknown departments, and name length. The client checks come from the field rules (`required`, `minLength`, `maxLength`, `min`, `max`, `inputType`).

## Known limits (existing platform behaviour)

- **Saves are rolled back in Preview.** Preview runs project-allowed procedures through the development SQL test runner, which uses a rollback transaction. A successful save reports the new ID, but the row is not kept. That is why the duplicate check uses the seeded "Ravi Kumar".
- **Expo export is blocked for this project.** The generator only accepts *registered gateway operations*, not project-allowed procedures (`ConnectionID:Schema.Procedure`). The export check reports "Gateway operation … is not registered", as noted in INCREMENT37_NOTES ("Generated app execution is not yet integrated").
- **Parameter types.** The SQL test runner accepts only varchar, nvarchar, int and bit parameters, so `@Salary` is NVARCHAR and the procedure converts and validates it.
