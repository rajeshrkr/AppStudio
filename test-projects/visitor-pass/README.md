# Visitor Pass — Studio app

One app for the security desk and the employees: the sign-in decides the home screen. Security registers the visitor with the host, the entry gate and the destination (with a live route preview), takes the visitor photo and confirms Gate In; the visitor gets a **navigation QR code** for the route inside the site. The host accepts the visitor, starts and ends the meeting. Security confirms Gate Out and the visitor gives **feedback** (QR link or on the device).

All data access goes through hand-written stored procedures (`MobileCode_Visitor_*`). The tested procedures from scripts 01–04 are used unchanged; `sql/05_VisitorPass_App.sql` adds the read procedures for the screens and the visitor photo.

![All screens](screenshots/visitor-pass-all-screens.png)

## Screens

| # | Screen | Route | Who | What it does |
|---|---|---|---|---|
| 1 | Sign In | `login` | all | User ID + password (`Login_sp`). The user is kept in app variables (`app.userCode`, `app.userName`, `app.userRole`); SECURITY opens Security Desk, EMPLOYEE opens My Visitors. |
| 2 | Security Desk | `security` | Security | Greeting, today's counts (Expected, On site, Ready to leave, Out today), search (name, mobile, pass no., host), filter Active / Expected / Checked out, visitor list with status. **Register visitor**. Sign out. |
| 3 | Register Visitor | `register` | Security | Visitor (name, 10-digit mobile, purpose), host (dropdown from `EmployeeList_sp`), entry gate and destination (dropdowns from `NavigationMasters_sp`) with a **live route preview** (`RoutePreview_sp`). **Create visitor pass** = `CreatePass_sp` + `AssignNavigation_sp`, then opens the pass. |
| 4 | Visitor Pass | `pass` | both | Pass no., status, visitor photo, **what to do next**, the button for the user's role and the pass status, visitor photo upload (before Gate In), navigation QR (after Gate In, until the host accepts), feedback QR and **Take feedback on this device** (after Gate Out), visit details, route on the site map, timeline. |
| 5 | My Visitors | `my-visitors` | Employee | Own visitors only: counts (Arriving now, With me, Expected, Out today), search, filter Active / Checked out / All, list. |
| 6 | Visitor Feedback | `feedback` | visitor (on the security device) | Stars and comments → `FeedbackSubmit_sp` (once). |

### Buttons by status

`PassGet_sp` returns which buttons and cards to show (`Can…` and `Show…` columns); data-source outputs set `visible`. The procedures check every rule again, so a stale screen cannot skip a step.

| Status (shown as) | Security | Host (employee) |
|---|---|---|
| REGISTERED (Registered) | Visitor photo + **Confirm Gate In** | — |
| GATE_IN (Checked in) | Navigation QR | **Accept - visitor met** |
| ACCEPTED (With host) | — | **Start meeting** |
| MEETING (In meeting) | — | **End meeting** |
| MEETING_ENDED (Ready to leave) | **Confirm Gate Out** | — |
| GATE_OUT (Checked out) | Feedback QR, Take feedback on this device | — |

### Visitor photo

The Visitor Pass screen has a **File Upload** that sends the photo to `PhotoSave_sp` (JPG / PNG / WebP, at most 2 MB, base64). In the app it asks **Take photo** (camera) or **Choose from gallery**; Preview opens the file picker. **Confirm Gate In** uses `GateIn_sp`: it refuses without a photo ("Take the visitor photo before Gate In."), stores the photo on the pass (`PhotoData`) and then runs the tested `Transition_sp 'GATE_IN'`. The photo is shown next to the visitor's name from then on.

### Links (navigation and feedback)

`PassGet_sp` builds the links from the app variable `publicLinkBase` (App Settings > App variables; default `https://visitor.example.com`): `…/visitor/navigation?token=…` and `…/visitor/feedback?token=…`. Only the security desk gets the links; the navigation link is active from Gate In until the host accepts (or 8 hours), the feedback link for 7 days after Gate Out and once. The browser pages themselves are described in `browser/README.md`.

### Site map

The **Indoor Navigation Map** draws the route from `RoutePoints` (as stored in `MobileCode_VisitorRoute`, e.g. `[[10,85],[20,85],[20,35.000],[42.000,35.000]]`) and pins the entry gate and the destination. Without a map image (`mapUrl`, https) it draws a neutral site plan.

## Sign-in users (sample data)

| User | Password | Role |
|---|---|---|
| security1 | demo123 | Security desk |
| emp101 (Anita Kumar), emp102 (Ravi Shankar), emp103 (Meena Raj) | demo123 | Employees (hosts) |

Passwords are plain text in `MobileCode_VisitorUser` for the demo only (scripts 01–04); use your own sign-in procedure for real users.

Sample visits for today (script 05) cover every status: Rahul Verma (Registered, route set), Demo Visitor (Registered, no route), Suresh Babu (Checked in), Lakshmi Narayanan (In meeting), Arjun Mehta (Ready to leave), Fatima Sheikh (Checked out, rated 5).

## Files

| File | Purpose |
|---|---|
| `sql/01_VisitorPass_Demo.sql`, `sql/02_Navigation_And_LinkExpiry.sql`, `functional-demo/sql/03_DemoLinks.sql`, `sql/04_RoutePreview.sql` | **Business database:** the tested tables, sample users and procedures (unchanged). |
| `sql/05_VisitorPass_App.sql` | **Business database:** `Dashboard_sp`, `PassSearch_sp`, `PassGet_sp`, the photo table, `PhotoSave_sp`, `GateIn_sp`, North Gate routes, sample visits. Re-runnable. |
| `sql/VisitorPass_StudioProject.sql` | **Studio database:** project, App Theme (Corporate Blue), app variables, camera / gallery permission, PM / Developer, component library version, SQL connection, 13 allowed procedures, 6 screens and their designs. One transaction. |
| `visitorPassDesigns.js` | Source of the designs. `build-studio-sql.js` regenerates the Studio script and `designs/`. |
| `setup-visitor-pass.js` | Creates the same project in a running Studio through its REST API. |
| `mock/visitorPassMock.js` | The procedures in JavaScript (same rules, columns and messages), for tests and Preview without SQL Server. |
| `designs/*.json` | The designs, App Theme and app variables as readable JSON. |
| `screenshots/` | The test run in Studio Preview. |
| `functional-demo/`, `browser/`, `studio-templates/`, `INCREMENT_8x.md` | Earlier increments (standalone web demo, browser page contract, notes). |

### Stored procedures used by the app (schema dbo)

| Procedure | Script | Used on |
|---|---|---|
| `MobileCode_Visitor_Login_sp` | 01 | Sign In |
| `MobileCode_Visitor_Dashboard_sp` | 05 | Security Desk, My Visitors (counts) |
| `MobileCode_Visitor_PassSearch_sp` | 05 | Security Desk, My Visitors (list) |
| `MobileCode_Visitor_EmployeeList_sp` | 01 | Register Visitor (host) |
| `MobileCode_Visitor_NavigationMasters_sp` | 02 | Register Visitor (gates, destinations) |
| `MobileCode_Visitor_RoutePreview_sp` | 04 | Register Visitor (route preview) |
| `MobileCode_Visitor_CreatePass_sp` | 01 | Register Visitor |
| `MobileCode_Visitor_AssignNavigation_sp` | 02 | Register Visitor |
| `MobileCode_Visitor_PassGet_sp` | 05 | Visitor Pass (details, buttons, links, route, timeline) |
| `MobileCode_Visitor_PhotoSave_sp` | 05 | Visitor Pass (photo upload) |
| `MobileCode_Visitor_GateIn_sp` | 05 | Visitor Pass (Confirm Gate In) |
| `MobileCode_Visitor_Transition_sp` | 02 | Visitor Pass (Accept, Start / End meeting, Gate Out) |
| `MobileCode_Visitor_FeedbackSubmit_sp` | 02 | Visitor Feedback |

## Run it

1. **Business database** (isolated test database, SQL Server 2016 SP1 or later): run `sql/01`, `sql/02`, `functional-demo/sql/03`, `sql/04`, then `sql/05`.
2. **Studio database:** the component library version must contain the 19 components the screens use (the script lists them and stops if one is missing); run `sql/03_MobileCode_Base_ComponentSeed.sql` and publish a version if needed.
3. **Studio database:** open `sql/VisitorPass_StudioProject.sql`, set the values at the top (project name, user names, business server / database / login) and run it.
4. **SQL password:** set `@CopyPasswordFromConnectionID`, or open **Projects → Visitor Pass → App Settings → SQL connections**, type the password and Save.
5. **Links:** in **App Settings → App variables**, set `publicLinkBase` to the HTTPS site of the visitor pages.
6. **Preview:** start at Sign In.

Or, instead of steps 2–4: `node test-projects/visitor-pass/setup-visitor-pass.js` (environment variables at the top of the file).

## Test cases (run in Studio Preview, 2026-11-03)

| # | Case | Expected |
|---|---|---|
| 1 | Sign in security1 | Security Desk: Expected 2, On site 3, Ready to leave 1, Out today 1 |
| 2 | Register: name, mobile, purpose, host Ravi Shankar, North Gate → Conference Hall | Route drawn from the North Gate; Create visitor pass → VP-000007, Registered |
| 3 | Rahul Verma → Confirm Gate In without a photo | "Take the visitor photo first." |
| 4 | Upload the photo → Confirm Gate In | Photo next to the name, Checked in, navigation QR, route and timeline |
| 5 | Sign in emp101 → Suresh Babu | Only own visitors; Accept → Start meeting → End meeting; status Ready to leave |
| 6 | Sign in security1 → Suresh Babu → Confirm Gate Out | Checked out, feedback QR, Take feedback on this device |
| 7 | Submit feedback without stars | "Tap the stars to rate your visit." |
| 8 | 4 stars + comment → Submit | Back on the pass: "Visitor feedback: 4 / 5 - …", timeline ends with Feedback received |

Automated: `generator/tests/visitorPassApp.test.js` (9 tests: the flow and its rules on the mock, counts and search by role, route helpers, designs, buttons by status, generation of the whole app).

## Known limits
- **QR in Preview:** Preview shows a QR placeholder; the generated app draws the real code.
- **Preview on a real SQL Server:** project procedures ask for confirmation and save changes in the allowlisted Development database, so a created pass is available to the next workflow step. Standalone **Test SP** calls still roll back. Use an isolated development database with SQL testing enabled.
- **Browser pages** for navigation and feedback are not part of this Studio app (see `browser/README.md`); the security device can take the feedback instead.
- **Demo sign-in:** plain-text demo passwords in `MobileCode_VisitorUser` (from script 01).
- **Same database as the Studio:** the visitor tables use the `MobileCode_` prefix, so `sql/99_MobileCode_Base_DeleteStudio.sql` would remove them too. Keep the visitor data in its own business database.
