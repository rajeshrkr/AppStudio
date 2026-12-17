# RNLCS — React Native Low-Code Studio: Release Notes

## Increment 75 — baseline (2026-10-30)
Increment 75 is the base. Earlier per-increment notes and hotfix scripts are removed, and their changes are part of this baseline.

### Database (`database/release`)
Run in SSMS on the Studio database, in this order. All the scripts can be re-run safely.
1. `RNLCS_Increment75_01_Tables.sql`: all tables, columns, constraints and indexes.
2. `RNLCS_Increment75_02_StoredProcedures.sql`: functions, views and all stored procedures. It ends with a check of the procedures the backend calls, which should return no rows.
3. `RNLCS_Increment75_03_ComponentSeed.sql`: master component metadata (48 built-in components, including Tracking Map from Increment 80). It needs the first Admin user, and never overwrites existing records. Afterwards, go to Admin > Component Library, add the components to a library version, and publish it.

Delete script:
- `RNLCS_Increment75_99_DeleteStudio.sql` removes every `MobileCode_` object and all its data.
- It runs as a preview by default; set `@Confirm = N'DELETE STUDIO'` to delete.
- Other tables are not touched.

Source and build:
- **Source of truth:** `database/tables`, `functions`, `views`, `sps` and `seeds`.
- **Rebuild the release scripts:** `python database/build_release_scripts.py`.
- **`deploy_database.bat SERVER DB [USER PASSWORD]`:** runs scripts 01–03 with `sqlcmd -I`.

### Studio features in the baseline
- **Components:** 45 designable controls in the palette, each with its own icon, grouped Basic / Data / Layout.
  - Includes List / Card List, Step Wizard, Signature Pad, Number / Currency, Multi-select Chips, Collapsible Section, Status Badge, Location Capture, Workflow / Timeline, Rating, OTP and Barcode Generate / Reader.
- **Designer:**
  - Form from stored procedure.
  - Details from stored procedure: a card of Display Fields filled when the screen opens.
  - Match result columns (Data tab).
- **Actions:**
  - Call & check result: one step for call, result-code check and messages.
  - Field validation messages clear when the value is corrected.
- **Demo apps:** `test-projects/approval-demo` (Certificate Approval) and `test-projects/employee-demo`.

### After the baseline
- **Form from stored procedure:** the Save action is now three steps instead of eight: Validate → Call & check result → Reset form. If Validate fails, a "Please correct the highlighted fields" toast is shown.
  - On success, the procedure's `MsgDesc` shows as a toast. If `MsgCode` is not 0, it shows as an alert. If the server can't be reached, "Cannot reach the server" is shown.
- **Fix:** a screen that uses Call & check result is now saved as schema 1.2. Before this, an older screen with that step failed validation on save.

## Increment 76 — Location & Tracking (2026-10-30)
A project-level policy for the generated app. It is stored with the device settings (`MobileCode_ProjectPermission.SettingsJson` → `locationPolicy`), so there is no table or stored procedure change in the Studio database.

| Test case | How to set it |
|---|---|
| 1. Location on for all screens | Location requirement = **All screens** |
| 2. Location on for selected screens only | Location requirement = **Selected screens**, plus **Requires location** in each screen's Screen settings |
| 3. Only inside an approved geofence (attendance) | **Geofence** on, with a stored procedure that returns the user's sites (`SiteName`, `Latitude`, `Longitude`, `RadiusMeters`) |
| 4. Background tracking (vehicle) | Tracking mode **Always / Trip-based / Both**, **Background tracking** on, and a stored procedure that receives `PointsJson` |

**Where to set it:**
- **Create Project (Admin):** Location requirement, geofence, tracking mode and background.
- **Project > Settings > Device Permissions & System Settings > Location & Tracking (PM):**
  - Everything from Create Project, plus the stored procedures.
  - Each procedure parameter is mapped to an app value: User code, Session token, Trip ID, GPS points (JSON), or Number of points. The mapping is suggested from the parameter names.
  - The GPS interval, minimum movement and batch size are also set here.
  - Saving switches on the Location and Background Location permissions, with default explanations.

**Actions:**
- **New steps:**
  - **Check location:** reads the GPS position and checks the approved area. It can save latitude, longitude, accuracy and site name to variables, for example as inputs of a Punch In procedure. Its branches are "If location OK" and "If outside / off".
  - **Start trip** (with an optional trip ID) and **Stop trip**.
- **Save login session** has a new optional **User code**, which is sent to the location procedures.

**Generated app (generator 0.6.0):**
- **Location gate:** covers a screen that needs location until location is on and, with a geofence, until the user is inside an approved site. It is rechecked every 30 seconds and when the app returns to the foreground.
- **Tracking buffer:** GPS points are kept on the phone (AsyncStorage) while offline, and sent in batches every N points or N minutes.
  - "Always" tracks from sign-in to sign-out, "Trip-based" between the Start trip and Stop trip steps, and "Both" from sign-in to sign-out with the trip ID added while a trip runs.
- **Background tracking:** uses `expo-task-manager`, an Android foreground-service notification, and the iOS background location mode.
- **New libraries:** `expo-task-manager` ~58.0.12 and `@react-native-async-storage/async-storage` 2.2.0 (Expo SDK 58 versions). They are added only when tracking is on.
- **Export rules:** export checks the location procedures like data sources. They must be registered gateway operations with the Anonymous role, and tracking needs a parameter mapped to "GPS points (JSON)".

**Preview:**
- **Check location** uses the browser's location. The geofence and GPS tracking run only on the phone.
- **Start trip and Stop trip** are recorded in the inspector.

**Sample:** `test-projects/location-demo/sql/LocationTracking_Sample.sql` contains the employee-sites and GPS-point tables, plus `MobileCodeSample_Attendance_Sites_sp` and `MobileCodeSample_Vehicle_Track_Save_sp` (OPENJSON, skips duplicate points).

## Increment 77 — Screen appearance (2026-10-30)
These settings let you build designs like a modern login screen. There is no database change; they are new optional Design JSON settings.

- **Screen settings > Appearance:**
  - **Hide title bar:** no header. The content starts below the phone's status bar, and the status bar text turns dark. The designer canvas marks the screen "title bar hidden".
  - **Background colour** and **Gradient to:** top to bottom, left to right, or diagonal.
  - **Decoration:** built-in shapes behind the content, in two colours of your choice: circles at the top, circles at the bottom, or a wave at the top.
  - **Background image:** an https URL, with Fill / Fit / Stretch and an opacity setting.
- **Styles:**
  - **Placeholder colour** for Text Box, Search Box and Number / Currency, for example white placeholders on coloured boxes.
  - **Icon** now has Size & position, so you can centre it with Align.
  - **Corner radius** now goes up to 999, which gives pill shapes and circles.
- **Designer canvas:** **Align** is now shown on the canvas too, matching Preview and the phone.
- **Generated app (generator 0.7.0):** the background is drawn with `react-native-svg`, which every app already has, so no new library is needed. The hidden title bar uses the safe-area insets.
- **Tests:** the generator suite `increment77Appearance.test.js` (7 tests) and the Studio `increment77.test.js` (4 tests).

## Increment 78 — Container Dock (2026-10-30)
Like .NET `Dock`, the **Container** has a new **Dock** property: None, Top, Bottom, Left, Right or Fill.

| Dock | On the screen | Inside a Container |
|---|---|---|
| **Top** | Fixed at the top; does not scroll (header bar, search bar) | At the top, full width |
| **Bottom** | Fixed at the bottom (action buttons, footer, tab bar) | At the bottom, full width |
| **Left / Right** | Side panel, full height of the middle area; width from the Width style (default 30%) | Same, inside the container |
| **Fill** | Takes all the remaining space (splash screen, main content) | Takes the remaining space |
| **None** | Normal flow (default; existing designs are unchanged) | Normal flow |

- **Content position / Content alignment:** new Container properties that set where the children sit. Start, centre, end, space-between and space-around for position; stretch, start, centre and end for alignment. For example, a logo centred in a Fill container makes a splash screen.
- **Rules:**
  - Only one Fill per level.
  - Dock works on the screen or inside a Container, not inside a Modal, Tabs, Columns, Collapsible Section or Step Wizard.
  - The validator explains both rules.
- **Designer canvas:** a **Dock: …** badge on docked containers. Preview and the app show the final layout.
- **Generated app (generator 0.8.0):** a new `components/DockLayout.jsx`. Screens without Dock are generated exactly as before.
- **Tests:** generator suite `increment78Dock.test.js` (6 tests).

## Increment 79 — App Theme (2026-10-31)
The Project Manager sets the look of the whole app in **Project > Settings > App Theme**. Every screen and control uses it, unless a design overrides a value with its own style.

- **Presets:** Corporate Blue, Emerald, Crimson Retail, Violet, Sunset Orange, and Midnight (dark). Start from one and change anything.
- **Colours:** primary, secondary, screen background, cards and inputs, headings, text, hints, borders, success, warning and error.
- **Text:** font size (Small / Normal / Large / Extra large). Every control's text follows it.
- **Shape and spacing:** spacing (Compact / Comfortable / Spacious) and corner radius (0–24).
- **Buttons:** shape (Rounded / Pill / Square) and style (Filled / Outline). Text on the primary colour is chosen for contrast.
- **Inputs:** style (Outlined / Filled / Underline).
- **Title bar:** primary colour or white, optionally with a centred title. The phone's status bar text follows it.
- **Live sample:** a sample phone in the settings shows the theme as you change it.
- **Readability check:** saving is refused when text would be hard to read on the cards.
- **Where it applies:**
  - The designer canvas and Preview show the project's theme. The page reloads once when you open a project with a different theme.
  - Generated apps get it in `theme/theme.js` (generator 0.9.0).
- **Storage:** saved with the project's device settings (`appTheme`), so there is no table or stored procedure change.
  - Saving the App Theme and saving Device Permissions keep each other's values.
  - Projects without an App Theme look as before; the old "Theme primary colour" is still used as the primary colour.
- **Tests:** generator suite `increment79AppTheme.test.js` (6 tests).

## Increment 80 — Tracking Map, and the QuickBite food order demo (2026-10-31)

### Tracking Map (new component, Data Components)
- **What it is:** a drawn street map with the route from a start (restaurant, warehouse, depot) to a destination, and the rider at a percentage of the way. There is no map library and no API key: it is drawn with react-native-svg, which every generated app already has.
- **Properties:** Rider position (0–100%), Route shape (1–4), Start label, Destination label, Rider label, Banner text (e.g. "Arriving in 8 min"), Show rider, Refresh every (seconds).
  - All of them can be filled from a data source (outputs), e.g. the progress from a stored procedure.
- **Event:** **On tick** runs every *Refresh every* seconds while the screen is open (e.g. Refresh data), and stops at 100%.
- **Where it works:** designer canvas, Preview and generated apps (generator 0.10.0). The route geometry is in `services/trackingRoute.js`.
- **Database:** `database/seeds/040_seed_components_increment80.sql`, included in `RNLCS_Increment75_03_ComponentSeed.sql`. After running it, add Tracking Map to a library version and publish it.
- The existing Map component (real maps) is unchanged and still not generated.

### Preview fix
- Navigate with mode **Reset** now starts again from the target screen, as in the generated app. Before, Preview replaced only the current screen, so a Back arrow still appeared (e.g. after sign in or after placing an order).

### QuickBite Food Order Demo
A new test project, `test-projects/food-order` (see its README), in an orange theme (App Theme Sunset Orange).
- **Flow:** OTP sign in → restaurants (search, offers, active order banner) → menu (tap to add, View cart bar) → cart (bill, address, payment) → place order → track on the Tracking Map (status moves on by itself; demo speed setting) → rate food and delivery.
- **Scripts:**
  - `sql/FoodOrder.sql`: business database, 9 tables, sample data, 14 stored procedures.
  - `sql/FoodOrder_StudioProject.sql`: Studio database, project and 7 screens.
- **Tests:** generator suite `foodOrderDemo.test.js` (8 tests).

## Increment 81 — App variables and list formulas (2026-11-01)

Work out values in the app at run time, e.g. a cart with its item count and amount, without a stored procedure for every tap.

### App variables (Project > App Settings > App variables)
- **What they are:** values every screen shares while the app is open (cart, cart count, amount, the signed-in user's name). Each has a name, a type (string, number, boolean, object, array), a starting value and a description. At most 50.
- **Read** them in any formula as `app.<name>`, e.g. `'View cart (' + app.cartCount + ')'`.
- **Change** them with a **Set variable** step: the Variable list now shows the screen variables and, below them, the app variables (`app.cart`). Custom JavaScript can use `app.getAppVar('cart')` / `app.setAppVar('cart', value)`.
- **Kept in memory only.** Nothing is written to the phone (the ERP data stays on the server). Closing the app, or a **Clear session** step (sign out), starts them again from their starting values. A new Preview run does the same.
- Every screen that shows an app variable updates by itself when it changes, in Preview and in the generated app.
- The designer's Variables list shows the project's app variables (read only), and formula checks know them: an unknown `app.<name>` is reported when the design is saved and when the app is generated.
- Only the Project Manager can change them (same as the other App Settings). They are stored with the device settings, so no database change is needed.

### List functions in formulas
Each one returns a new list, which a Set variable step stores:

| Function | Example | Result |
|---|---|---|
| `count(list)` | `count(app.cart)` | number of rows |
| `sum(list, field)` | `sum(app.cart, 'Qty')` | total of a field (existing) |
| `sumProduct(list, a, b)` | `sumProduct(app.cart, 'Qty', 'Price')` | total of a × b, e.g. the amount |
| `addOrIncrease(list, item, key, qty[, step])` | `addOrIncrease(app.cart, event.row, 'ItemID', 'Qty')` | adds the row with Qty 1, or adds 1 to its Qty |
| `decreaseOrRemove(list, keyValue, key, qty[, step])` | `decreaseOrRemove(app.cart, event.row.ItemID, 'ItemID', 'Qty')` | takes 1 off; removes the row at 0 |
| `removeItem(list, keyValue, key)` | `removeItem(app.cart, 3, 'ItemID')` | list without that row |
| `setItemField(list, keyValue, key, field, value)` | `setItemField(app.cart, 3, 'ItemID', 'Note', 'Less spicy')` | changes one field of that row |
| `findItem(list, keyValue, key)` | `findItem(app.cart, 3, 'ItemID').Qty` | the row, or empty |
| `filterItems(list, field, value)` | `filterItems(vars.menu, 'VegText', 'Veg')` | rows where field = value |
| `addItem(list, item)` / `emptyList()` / `withField(item, field, value)` | | add a row / an empty list / a copy of a row with one field set |

A list holds at most 1000 rows.

### Formulas in properties ("fx")
- Text, number and on/off properties have an **fx** button in the Properties panel: it switches the property between a fixed value and a formula, edited in place with the same check as the action editor (e.g. a Button text `'Place order - ₹' + app.cartTotal`). Column-name settings (Title column, Key column…) stay plain.
- **Visible** and **Enabled** can be a formula too, e.g. show Clear cart only while `app.cartCount > 0`.
- **Card List and Data Grid: "Rows from formula"**, e.g. `app.cart` or `vars.menu`. The list shows that list and updates by itself when it changes. A list with Rows from formula cannot also be filled by a data source or a Set property step, and an editable Data Grid cannot use it (the check says so on save).

### Where it works
Designer, Preview and generated apps (generator 0.11.0; the generated app gets `services/appState.js`). No database script changes: release scripts 01–03 are unchanged.

### Quick Cart demo
A new test project, `test-projects/quick-cart` (see its README): a cart kept in the app, with no stored procedure until the order is placed.
- **Shop:** menu list (a screen variable, "Rows from formula" = `vars.menu`); tap an item: `app.cart = addOrIncrease(...)`, then `app.cartCount` and `app.cartTotal` are worked out again; the bottom button shows "View cart | 3 items | ₹215".
- **Your Cart:** "Rows from formula" = `app.cart`; tap an item to take one off; bill (item total, delivery fee, 5% tax, to pay); Clear cart; Place order.
- **Scripts:** `sql/QuickCart_StudioProject.sql` (Studio database only; no business database), or `setup-quick-cart.js` (REST).
- **Tests:** generator suite `increment81AppVariables.test.js` (9 tests).

### Known limits
- Exporting a project needs its procedures registered as gateway operations. Project-allowed procedures alone are not enough. This includes the location procedures.
- **Background tracking:** the phone's battery saver can still pause it, and it needs a development or EAS build; Expo Go cannot run background location.
- **Preview limits:** Preview does not show the location gate on screens.
- **Designer canvas and Dock:** the canvas shows docked containers in design order, each with a Dock badge. Use Preview to see the docked layout.
- Backend integration tests (`backend/tests/integration`) still expect older responses and need updating. The unit tests pass.

## V9 base update — REST API endpoints, Visual SP Builder, base housekeeping (2026-11-02)

New base (Rajesh, 2026-11-02): Increment 81 plus REST API endpoints (phases 1-6, see `docs/RNLCS_V9_REST_API_Integration.md`) and the Visual SP Builder (script only, see `docs/RNLCS_V9_Visual_SP_Builder.md`). The modular `database/` folder is no longer shipped; `sql/` holds the consolidated scripts.

Housekeeping on top of it:

- **`sql/99_MobileCode_Base_DeleteStudio.sql`:** the delete script again (preview first; `@Confirm = N'DELETE STUDIO'` deletes). It finds `MobileCode_` objects by name, so it also removes the REST API endpoint and credential tables and procedures.
- **Backend SQL script lookup** (`backend/scripts/sqlScriptFiles.js`): without the `database/` folder it uses `sql/01` and `sql/02`, so the coding-rules test checks the consolidated scripts again (it found no scripts before). The naming checks accept names with or without `dbo.`.
- **Designer palette:** the *Advanced Components* group (Indoor Navigation Map) is listed; before, that component could not be added from the palette.
- **REST editor note** in the Data tab now says that Preview runs the approved endpoint and the generated app does not use the approval yet.
- **Tests:** the Preview REST tests follow the approved-endpoint flow (by ID, Development only, writes confirmed, unapproved / changed / path-placeholder endpoints refused). Vitest skips `*.node.test.js` (run with `node --test`).

No database change: scripts 01-03 are unchanged.

### Known limits
- The generated app still calls REST data sources by path; only Preview enforces the approved endpoint.
- Coding-rules findings that were already in the base: inline SQL in the project SQL connection / test services, project transfer and the AI mock export; the `UX_MobileCode_OneStartScreen` index name.


## Increment 82 — Visitor Pass app and QuickBite re-check (2026-11-03)

Generator version **0.12.0**. No Studio database change (scripts 01–03 and 99 unchanged).

### Visitor Pass app (`test-projects/visitor-pass`)
One professional app for the security desk and the employees, built on the base's tested `MobileCode_Visitor_*` procedures (scripts 01–04 unchanged) — six screens: **Sign In** (role decides the home screen; user kept in app variables), **Security Desk** (counts, search, filter, list, Register visitor), **Register Visitor** (host, entry gate, destination, live route preview), **Visitor Pass** (status, next step, buttons for the role and status, photo, navigation QR, route map, timeline, feedback QR), **My Visitors** (employee's own visitors) and **Visitor Feedback** (stars and comments on the device). Corporate Blue theme.
- `sql/05_VisitorPass_App.sql` (business database, hand-written, re-runnable): `Dashboard_sp`, `PassSearch_sp`, `PassGet_sp` (details, `Can…` / `Show…` flags, links from the app's `publicLinkBase`, route, timeline), visitor photo table, `PhotoSave_sp`, `GateIn_sp` (Gate In only with a photo, then the tested `Transition_sp`), North Gate routes, sample visits in every status.
- The visitor photo at Gate In comes from the 31 Oct tested version of the demo.
- `VisitorPass_StudioProject.sql`, `setup-visitor-pass.js`, `mock/visitorPassMock.js`, screenshots, README. The old 3-screen designs (`visitorStudioDesigns.js`) are replaced.
- Tested end to end in Studio Preview (register, photo, Gate In, host accept / start / end, Gate Out, feedback).

### Components
- **Indoor Navigation Map:** draws a neutral site plan when there is no map image (before: "Configure common factory map URL"), draws routes at the right length in both directions, pins the entry gate and the destination, and accepts route points as `[{x,y}]`, `[[x,y]]` or the JSON text a procedure returns (`services/indoorRoute.js`).
- **File Upload (app):** for images, asks **Take photo** (camera) or **Choose from gallery**; before, the gallery only.
- **Image:** also shows a PNG / JPEG / WebP data URL bound from a procedure.
- **Status Badge (auto colour):** visit words (Registered, Checked in, With host, In meeting, Ready to leave, Checked out) and order words (Order placed, Preparing, On the way …).

### Studio
- **Preview, File Upload to a project procedure:** a gateway upload target `connectionId:schema.procedure` now runs through the project's allowed procedures, like data sources (before: "One or more fields are invalid").
- Removed an unused function in `previewDataSources.js` (lint error from the REST API change).

### QuickBite (`test-projects/food-order`)
Run again end to end in Preview on the new base; screenshots refreshed. The demo OTP hint is one box; order statuses get the blue status colour; README and builder point to `sql/03_MobileCode_Base_ComponentSeed.sql`.

### Tests
- `generator/tests/visitorPassApp.test.js` (9 tests) and `studio/.../visitStatusTone.test.js` (2 tests), all passing.

### Known limits
- Preview shows a QR placeholder; the app draws the real code.
- The visitor browser pages (navigation / feedback links) are not part of the Studio app (`browser/README.md`).
- The visitor tables use the `MobileCode_` prefix: keep them in their own business database (the Studio delete script removes `MobileCode_` objects).

## Increment 83 — QuickBite pictures (2026-11-03)

No Studio database change. Generator version stays 0.12.0.

- **Pictures in the food app:** every restaurant has a cover and every menu item a picture. The Restaurants, Menu and Cart lists show them (Card List image), and the Menu screen opens with the restaurant cover (Image).
- **Where pictures come from (hand-written SQL):** `ImageKey` on restaurants and menu items; `MobileCodeSample_FD_fn_ImageUrl` returns `ImageBaseUrl` + key + `.jpg` when the setting is filled (your HTTPS image server), otherwise a data URL of the picture stored in `MobileCodeSample_FD_Image`. `Restaurant_List_sp`, `Restaurant_Get_sp`, `Menu_List_sp` and `Cart_Get_sp` return `ImageUrl`.
- **New `sql/FoodOrder_Images.sql`** (run after `FoodOrder.sql`): 32 demo pictures, drawn illustrations of each dish (300 x 200) and each restaurant (600 x 267), at most 16 KB each; also in `images/*.jpg`. Replace them with real photos by hosting files with the same names and setting `ImageBaseUrl`.
- **Card List (card layout):** images are 88 x 66 landscape thumbnails (were 48 x 48 squares); the list layout is unchanged.
- **Tests:** `foodOrderDemo.test.js` checks pictures for every restaurant and item, both sources, and that the files match the SQL script (10 tests). Tested end to end in Studio Preview; screenshots refreshed.

## Initial Admin login in script 02 (2026-11-03)

- `sql/02_MobileCode_Base_StoredProcedures.sql` ends with a block that creates the first Studio login **admin / Admin@123** (role Admin, bcrypt hash) when no user `admin` exists, through `MobileCode_User_Createsp`. Re-running never changes an existing password; `@ResetPassword = 1` resets it to Admin@123.
- Fresh install or after `99_MobileCode_Base_DeleteStudio.sql`: run 01, 02, 03 and sign in as admin. Then create your own Admin user and deactivate `admin`.

## Component seed: Tracking Map and Indoor Navigation Map (2026-11-03)

- `sql/03_MobileCode_Base_ComponentSeed.sql` was missing the master components **Tracking Map** (Increment 80) and **Indoor Navigation Map**, so after a fresh install they did not appear in Admin > Component Library or the designer palette. A new last section seeds both (Published, idempotent; existing records are never changed). Every catalog component is now in the seed.
- Existing database: run script 03 again, then in Admin > Component Library add the two components to a library version and publish it.

## Library version: Tracking Map and Indoor Navigation Map always available (2026-11-03)

Problem: the Screen Designer palette, the canvas and the app export use only the components in a project's **component library version**. After a fresh install there is no version until an Admin publishes one, and a version published before the map components were seeded does not contain them, so projects such as the food app had no Tracking Map / Indoor Navigation Map. The demo setup scripts also never assigned a version to the project.

- **`sql/03_MobileCode_Base_ComponentSeed.sql`** ends by publishing a library version with every Published component when there is none yet, or when the newest version is missing a Published built-in component. Existing versions and project assignments are not changed; the script shows the newest version and has a commented statement to move a project to it.
- **Setup scripts** (food, Visitor Pass, approval, employee, Quick Cart) pin the new project to the newest library version that has every component its screens use, publishing one if none has (`test-projects/libraryVersion.js`); the designs use that version's components.
- **An existing project** (for example the food app): Admin > Component Library > publish a version (or re-run script 03), then Project > Component library: choose the new version.

## Permanent fixes on the 2026-11-15 base (2026-11-15)

- **Monitoring tables follow the naming standard:** `MobileCode_Mon_LogPolicy`, `MobileCode_Mon_LogPolicyAudit` and `MobileCode_Mon_Event` are now `MobileCode_MonLogPolicy`, `MobileCode_MonLogPolicyAudit` and `MobileCode_MonEvent` (script 01; the procedures in script 02 use the new names; procedure names and the backend are unchanged).
- **`MobileCode_MonEvent.EventID` is `CHAR(36)`** (the event's own ID as text, stored in capitals) instead of a GUID type, so no `UNIQUEIDENTIFIER` is used. `MobileCode_Mon_Event_Batch_sp` checks the ID's format and still ignores an event sent twice.
- **Existing databases:** script 01 renames the old tables and their indexes and converts `EventID` in place, keeping the data. No separate script: just run 01 and 02 again.
- **Setup scripts** pin the new project to a library version with every component its screens use again (`test-projects/libraryVersion.js`; it was missing from this base).
- Removed a leftover Vite temporary file (`studio/vite.config.js.timestamp-*.mjs`) and the empty `database/` folder.

## Increment 84 — Generic API execution mode (2026-11-16)

Project > Execution Mode now runs **Generic API** projects for real; **Direct SP Call** and **API Call** are unchanged. Screens and actions do not change between modes. Details: `EXECUTION_MODE_README.md`.

- **Settings:** addresses per environment; request mapping (procedure field, schema, parameters as object or list, `@` names, fixed fields, live example body); response mapping (result sets, rows, return value, output parameters, message, success flag); sign-in (API key, Bearer, Basic) kept encrypted on the server; **Test call**.
- **Backend:** `features/genericApi/genericApiContract.js` (request / response mapping), `genericApiService.js` (allowed-list check, host rules with `RNLCS_GENERIC_API_ALLOWED_HOSTS`, no redirects, time and size limits, credentials). Preview's allowed-procedure execute route and the gateway (generated apps, `connectionId:schema.procedure`) use it when the project is in Generic API mode; gateway calls are audited.
- **SQL (scripts 01 / 02):** Generic API columns on `MobileCode_ProjectExecutionMode`; `MobileCode_ProjectExecutionMode_Get_sp`, `_GetSecret_sp`, `_Save_sp` replace the inline SQL of the Execution Mode routes.
- **Tested:** 13 new backend tests (mapping shapes, failures, credential header, host rules, gateway allow-list); QuickBite run end to end in Studio Preview through a stand-in company API (list parameters with `@`, results under `$.data` as Table / Table1, success flag) with no design change; switching back to Direct SP uses SQL again.
- **Known limit:** installed apps still need the gateway's signed-in identity (unchanged; app user sign-in is next).


## Increment 85 — Clear error messages; technical details for Admin (2026-11-16)
- **Root cause of the App Monitor 500s on `POST /api/development-status/:id/status`:** the status procedure rejects with `THROW 51010–51024` (e.g. "invalid status transition", "not assigned"), but only `THROW 504xx` was recognised, so every such rejection became "An unexpected error occurred" with HTTP 500 and no error code. Every procedure `THROW` 50000+ is now shown as written, with 400 / 403 / 404 / 409 from its wording. The status and functional-test messages in script 02 now say what to do (e.g. "The status moves one step at a time. Current status: …; selected: …").
- **Clear messages for everyone:** `shared/errors/errorDetails.js` maps common SQL errors: required value missing (515), too long (8152 / 2628), wrong format (245 / 8114 / 241), in use (547 delete), related record missing (547 insert), duplicate (2601 / 2627), deadlock (1205), database not updated (2812 / 208 / 207 / 201), permission (229 / 262), storage full, login, timeout, unavailable. Unknown errors say "Give the reference below to the administrator". Project SQL test, discovery, gateway, Generic API and API endpoints use the same rules.
- **Admin only — technical details:** procedure, table / object, column, constraint / index, duplicate value, SQL error number, state, severity, line, driver code, exception and the original message (passwords, keys and tokens masked). Returned in the API error (`error.technical`) only when the caller is Admin; shown in the error panel ("Technical details (Admin)"), in a panel at the bottom right of every screen (also screens that show only a text message), and in App Monitor / Studio App Monitor details. Project Manager, Developer and app users get the same clear message without these details.
- **Monitor:** each failed request now records its error code (direct 4xx answers as `HTTP_4xx`), the message the user saw and, for Admin, the technical block. The list has a Message column. Parameter values, request bodies and stack traces are still never stored.
- **Generated apps:** a failure without a server message now says what happened (permission, not found, changed by someone else, server not reachable, timeout); server errors add the reference.
- **Tested:** 11 new backend tests (`errorDetails.test.js`), 2 Studio tests, SQL test service and integration expectations updated; checked in the Studio as PM (clear message only) and Admin (technical panel and monitor details) — `docs/errors-*.png`.
- **Unreachable API, reason named (Generic API test call / Preview / apps, REST API endpoints):** "could not be reached" is replaced by the cause from the network error: untrusted company certificate (set `NODE_EXTRA_CA_CERTS`), expired certificate, certificate for another host name, http / https mismatch, nothing listening on the port, connection closed (firewall / proxy), no answer (firewall / proxy), no route, host not found; a time-out names the host and the limit. Admin also sees the error code and connected address. `shared/errors/networkErrors.js`; 2 new tests.
- **Fix: Generic API / REST API URLs with a host name failed with `ERR_INVALID_IP_ADDRESS`.** The connection is pinned to the address checked by the host rules; Node.js 20+ asks for that address as a list (`{ all: true }`) and got a single value. `shared/utils/pinnedLookup.js` answers both forms; the Generic API and REST API endpoint calls use it. Earlier tests used IP addresses only, which skip the lookup; a host-name test is added.
- **Generic API replies with `Recordset1`, `Recordset2` …:** found without setting a path (also `Table` / `Table1`, `ResultSet1`, `recordsets`), in number order. When no rows are found, the reply says where it looked and which fields the API returned, instead of an empty result. The Execution Mode test call now shows "What screens receive" next to "The API's own reply" (first 4 KB; password / token fields masked) to set up the mapping. 1 new test.
- **Generic API time-out or failure names the parameters:** the message adds "Sent: … Not sent: …" by comparing the call with the procedure's parameters (from the project SQL connection; names only, never values). Many APIs never answer when the procedure fails for a missing parameter, which showed as a 30-second time-out in Preview. 1 new test.
- **Design time always Direct SP:** Test SP in the SP Workspace (and Detail from procedure / Dropdown options) runs the procedure directly on the development database with rollback in every execution mode; it was refused in Generic API mode ("The Generic API cannot roll back"). Only the run-time call — Preview and generated apps — follows Project > Execution Mode. 3 new route tests.

## Increment 88 — Seat Map component and CineQuick movie booking sample (2026-11-16)
(Numbered 88 because test-projects/visitor-pass already has its own Increment 86 and 87 notes.)
- **New component: Seat Map** (Advanced Components). Seats come from a stored procedure, one row per seat (SeatCode, RowLabel, SeatNo, Status Available / Booked / Blocked, SeatClass, Price; the column names are properties). Classes with prices, rows in procedure order, aligned seat numbers, gangways ("Aisle after" e.g. 4,10), sold and blocked seats, max seats per booking, screen, legend, selected seats and total. Seats size themselves to the phone width. The value is the selected seat codes as text ("F7,F8") for a procedure parameter; Required and Max seats are checked by Validate; Reset clears it. Works in the Screen Designer (sample layout until data arrives), Preview and the Expo app.
  Files: `generator/app-template/components/SeatMap.jsx`, `services/seatLayout.js`; catalog, screen rules, validation, design validator (aisle text); Studio canvas, Preview, data-source targets (seats, value), action steps; `sql/03` seeds it and publishes a new library version.
- **Sample: CineQuick** (`test-projects/cine-quick`): 7 screens (Sign In, Movies, Shows, Select Seats, Booking Summary, Ticket, My Bookings), CineQuick red App Theme, app variables. `sql/CineQuick.sql` has 7 tables and 14 hand-coded procedures plus 2 internal ones, sample data and these rules:
  - 7-minute seat hold; a seat taken meanwhile is reported and the map reloads;
  - a filtered unique index against double booking;
  - booking closes 10 minutes before the show; cancellation up to 2 hours before;
  - fee and GST; QR ticket.
  Also: mock, setup script, Studio-database script, README, screenshots.
- **Tested:** 17 new generator tests (Seat Map 8, CineQuick 9); Studio Preview walk-through, including a seat taken by another customer before Proceed; the generated app's 103 code files compile. `CineQuick.sql` was not run on SQL Server here (the mock implements the same rules).

## Increment 89 — Screen Designer and Preview fit a laptop screen (2026-11-16)
- **Preview "Fit"** now fits the phone into the space left in the window (e.g. 1366 × 768 laptop): the phone is drawn at a readable size (at most 85%, at least 55%) and its height is shortened to the window; the screen content scrolls inside the phone and docked bottom buttons stay at the bottom. The info line shows the size used ("79% · phone shortened to fit, screen scrolls"). 50 / 75 / 100% still show the full device height.
- **Preview controls in one row:** narrower selects, orientation and Restart as icons, smaller side panel on laptop widths. The page subtitle moved to the info line's tooltip. The "No API base URL" warning is shown only when a screen uses a REST data source.
- **Screen Designer:** the workspace fills the window down to its bottom edge on short screens. The phone fills the canvas height and is drawn smaller on short canvases (down to 80%; tablet narrower to fit the width) with a scale transform, so drag and drop still lands correctly (CSS zoom broke drop positions). Thinner frame and title bar.
- Files: `shared/hooks/useAvailableSize.js` (measuring and fit rules, 2 tests), `shared/styles/laptop-fit.css`, `PreviewPage.jsx`, `DesignerWorkspace.jsx`. Checked at 1366 × 610 and 1920 × 950 viewports (`docs/laptop-fit-*.png`).

## Increment 90 — App sign-in: every app call carries @UserID and @DeviceID from a server session (2026-11-16)
- **Login stays on the company server** (HRMS / ERP): set the login procedure and its user ID column in Project › Execution Mode › App sign-in, with a session length (default 8 hours).
  - The installed app sends the login through `/api/app/:projectId/:environment/login` with its device ID (created once per installation, kept in secure storage).
  - When the login answers OK (MsgCode 0, or no MsgCode), the Studio server opens a session for the returned user ID and that device. Only a SHA-256 hash of the token is stored.
- **Every later call** (gateway, Direct SP or Generic API) carries the session (`X-App-Session`). The server fills `@UserID` and `@DeviceID`; values the app sends under those names are dropped.
  - Generic API: always sent.
  - Direct SP: sent when the procedure declares them.
  - The session must match the project and environment.
- **Refusals:** no session, expired, signed out or blocked device each give a clear message; the app goes back to its login screen. Logout (ClearSession) also ends the server session.
- **Admin / PM — App Sessions page:** active sessions by user and device; sign out a session or a user; block / unblock a device (blocking signs it out at once and refuses new logins). Audit-logged.
- **Screen Designer:** `@UserID` / `@DeviceID` show as "filled by the server" and are not mapped. **Preview** simulates the session (user from the Preview login, device `PREVIEW-<Studio user>`).
- **SQL:**
  - script 01: `MobileCode_ProjectAppLogin`, `MobileCode_AppSession`, `MobileCode_AppDeviceBlock`;
  - script 02: `MobileCode_ProjectAppLogin_Get_sp` / `_Save_sp`, `MobileCode_AppSession_Create_sp` / `_Validate_sp` / `_Revoke_sp` / `_List_sp`, `MobileCode_AppDevice_Block_sp`. A blocked device reports "blocked", not "signed out".
- **CineQuick** uses it: the procedures take `@UserID` (mobile number) / `@DeviceID` instead of `CustomerID`; screens, setup script and Studio install script updated.
- **Tested:**
  - 5 backend session tests; CineQuick tests on `@UserID`.
  - An installed-app run over HTTP: no session refused; app-sent UserID ignored; another user cannot read a booking; wrong environment, device block and logout refused.
  - Preview walkthrough; the generated app's 104 code files compile.
- **Limits:**
  - Direct SP from an installed app runs on databases enabled for the SQL test runner (development / test); production apps should use the Generic API.
  - In Preview the Studio user's browser supplies the test user (development data only).
  - Projects without App sign-in: installed apps cannot call project procedures (as before).
  - Visitor Pass and QuickBite still send their own user codes; they move to App sign-in the same way as CineQuick.

## Increment 91 — Generated app: one UI file and one backend folder per screen (2026-11-16)
- **New layout** of every exported Expo app (example: the `seats` screen):
  - `app/seats.jsx`: the route, one line (`export { default } from '../screens/seats'`).
  - `screens/seats.jsx`: the UI only — components and what they show.
  - `backend/seats/seats.data.js`: one small, named function per data call (stored procedure / API), e.g. `showSeats()`, `bookingHold()`; each output is listed with the component name it fills.
  - `backend/seats/seats.actions.js`: `openScreen()` and one function per action (on press, on change, on focus).
  - `backend/seats/seats.store.js`: the screen's starting state.
  - `backend/seats/seats.config.js`: parameters, component names, validation rules, clearable fields.
- **Shared helpers** (in `services/` and `components/`, used by every screen, no copies per screen):
  - `services/screenStore.js`: `createScreenStore()` — the store actions every screen had inline.
  - `services/dataLoader.js`: `loadData()` — loading flag, cancel, outputs, error on the first output.
  - `services/useScreen.js`: `useScreen()` — parameters, host, open / focus / leave.
  - `components/LoadingOverlay.jsx`.
- **Data-call names** come from the procedure (last two words: `MobileCodeSample_CQ_Show_Seats_sp` → `showSeats`) or the REST call (`GET /orders` → `getOrders`); ids stay in the `DATA_SOURCES` map.
- A screen file shrinks to about a third (CineQuick `seats`: 110 lines of UI; 137 lines of backend in four files). The exported README explains the layout.
- No change to designs, Studio Preview, the database or the API: Preview runs the same `services/actions.js` steps.
- **Tested:** generator tests on the new paths (no new failures against the baseline); Studio 97/97; the CineQuick app (128 files) bundles screen by screen with esbuild with every import resolved.

## Increment 92 — Complete application in one click (2026-11-18)
- **Development Status page:** when the Project Manager selects "Complete Application", a new panel completes everything in one click.
  - It shows first what will change: the screens that move to Screen Completed and the screens that get a PASS functional test.
  - One remark, then confirm. On the server, one transaction does it all; every screen and the application get a status-history row ("Application completed: <remarks>").
  - The step-by-step controls stay below for anyone who wants them.
- **Rules kept:**
  - Project Manager of the project only.
  - Refused when another user changed the status meanwhile (revision check).
  - Refused when a screen's latest functional test is FAIL: that screen is named, and the PM records a PASS for it first.
  - A project with no screens cannot be completed.
- **SQL (script 02):** `MobileCode_Project_CompleteApplication_sp`. No table changes.
- **API:** `POST /api/development-status/:projectId/complete-application` `{ expectedRevision, remarks }`.
- **Tested:** route tests (the user and role come from the session, never the request body; bad input never reaches the database); Studio plan tests (3); Studio 100/100. The procedure was reviewed but not run on SQL Server here; run script 02 and try it on a test project.
- **CineQuick SQL fix (same day):** `Show_List_sp` counted free seats with a subquery inside `SUM` (Msg 130). Taken seats are now joined in first.

## Increment 93 — Build the Android APK on Expo EAS and follow it live (2026-11-18)
- **Build APK** (Admin, Build Requests): choose the API (Development / Testing) and press Build APK. The Studio server exports the app, links it to the Expo project `@<account>/<slug>` (created the first time; Expo creates the signing key), uploads it and returns at once.
- **Build monitor** (Admin and the project's PM): steps Prepare app source › Link Expo project › Upload to Expo › Wait in queue (position, estimated wait) › Build on Expo (current step: Install dependencies, Prebuild, Building the APK (Gradle)…, last log lines) › APK ready (Download APK + QR code for a phone). Open on Expo, Cancel build, earlier attempts, auto refresh.
- **Failures** show Expo's reason, the failed step by name, a clickable help link and the last log lines; Build APK again starts a new attempt. Every step is also in View Logs.
- **Server-side monitor** (`buildMonitor.js`): checks Expo every 15 s through Expo's build API with the token; reads running builds from the database, so it resumes after a restart; closes builds stuck while preparing (30 min) or without result (4 h).
- **Fixed from the old, untested flow:** upload from a non-git folder (`EAS_NO_VCS`), no project linking, blocking one-hour wait with no progress, builds lost on restart, inline SQL (now stored procedures only), `eas-cli` needing a global install (now a backend dependency).
- **Code:** `backend/src/features/expo/` split into small files: `expoSettings`, `easCli`, `expoApi`, `buildProgress`, `buildStore`, `buildRunner`, `buildMonitor`, `expoRoutes`. Studio: `features/expo/BuildMonitor.jsx`, `buildSteps.js`; `qrcode` added.
- **SQL:** script 01 adds monitoring columns to `MobileCode_ExpoBuild`; script 02 adds `MobileCode_ExpoSettings_Get_sp` / `_Save_sp`, `MobileCode_ExpoBuild_Create_sp` / `_Update_sp` / `_List_sp` / `_ListActive_sp`.
- **Setup:** see `EXPO_EAS_IMPLEMENTATION.md` (Expo token, `EXPO_TOKEN_ENCRYPTION_KEY`, `npm install` in backend).
- **Tested** against stand-ins for the EAS tool, Expo's API and the database, with the real CineQuick export (8 tests), and in the browser (queue, steps, APK ready, failure, cancel). Not yet run against the real Expo service.

## Increment 94 — Generated code: one UI file and one logic file per screen, names, readable steps, debug trace (2026-11-18)
- **Two files per screen**, side by side (replaces Increment 91's `backend/<screen>/` folder of four files):
  - `screens/<screen>.jsx` — what the screen shows. Components are read by their Studio name: `c.seatPicker.seats`; events call the logic: `logic.onHoldSeats({ ...ctx, event })`. A comment above each component gives its name, type, which data call fills it and which action it starts.
  - `screens/<screen>.logic.js` — what it does, always in the same four sections: 1. Settings (names, parameters, validation rules — one line per field), 2. State (first values, by id with the name as comment), 3. Data calls (one function per procedure / API, with a comment of what it sends and which component gets which result), 4. Actions.
  - `app/<screen>.jsx` stays a one-line route (Expo Router needs it).
- **Actions read like the design:** numbered steps with a comment in words above each (`// 3. Call customerSignIn() and check its result code ($.MsgCode = 0); if not: "Sign in failed"`), components and data calls by name in the step settings, plain `if / else` for "If it fails" and conditions (`YES` / `NO`), and the action's trigger in its header (`When continueButton is pressed`).
- **Debug trace** (`services/trace.js`): Development / Testing builds write each action, step and data call to the console — `[login] ▶ Sign in`, `✓ 1 Validate 0 ms`, `→ customerSignIn MobileCodeSample_CQ_Customer_SignIn_sp ✓ 41 ms MsgCode 0, 1 row`, `✗ 3 Call & check result  Enter a valid 10-digit mobile number.` Step numbers match the logic file. Only names, results and times — never typed values. Off in production; `setTraceEnabled()` can switch it.
- **Same behaviour as the Studio preview:** steps still run through `services/actions.js`; state is still kept by design id inside; names are turned into ids in one place (`services/nameIds.js`, used by the screen host). The action parity test (every step, every branch: app vs preview) runs again and passes.
- Shared helpers: `useScreen(logic)` (returns `c`, `set`, `setProps`, `ctx`, `params`, `st`), `screenStore` (by name and by id), `dataLoader`, `steps`, `trace`, `nameIds`. The exported README explains the layout and how to debug.
- Data-call parameter names stay quoted (`"Password": ...`) so the export's secret check does not read them as a password in the code.
- **Tested:** generator tests (126 pass; the 17 that need the missing `samples/` folder unchanged — with a copy of the old samples, 207 of 211 pass, the 4 others are older and unrelated); the action parity suite (7); the CineQuick app bundled screen by screen with every import resolved; the generated sign-in action run with the trace on (empty form, wrong number, valid customer). Studio 103/103.

## Fix (2026-11-19) — APK build: "Failed to resolve plugin for module expo-router" at Link Expo project
- **Cause:** `eas init` / `eas build` read `app.json` with its plugins (`expo-router`), which must be installed; the exported app had no `node_modules` on the Studio server.
- **Fix:** a new step after the export installs the app's packages (`npm install --ignore-scripts`), cached by `package.json`: the first build of an app version takes a few minutes, later builds link the cached packages in seconds (`EXPO_NPM_CACHE_DIR`). Packages are never uploaded (EAS always leaves `node_modules` out; Expo installs in the cloud). npm is started through Node (works on Windows without a shell); EAS is told the app folder is the project root (`EAS_PROJECT_ROOT`).
- The Studio server now also needs access to the npm registry (or a company mirror).
- **Tested:** your error reproduced with Expo's own config reader on the generated CineQuick app without packages, and gone after the new step installed them (real `npm install`, 63 s first time); the real `eas init` gets past reading the app (stops here only because Expo is not reachable from the test environment). Build flow tests: 10 (stand-in `eas` now refuses an app without packages, like the real one; install once and reuse; failed install shown with npm's message).

## Fix (2026-11-19) — Expo settings: clear Test Connection, account checked before a build
- **Test Connection** asks Expo who the token belongs to and which accounts it can build for, then checks the account entered: "Connected to Expo as build (robot user). It can build for: rajeshkanna_r." A wrong account or token gives a clear message listing the accounts the token can use (no more bare HTTP 500). It also checks the EAS tool runs on the server.
- **Build APK** runs the same check first: a wrong account is refused at once, before the app is prepared.
- The account field is the Expo account or organisation (as in `expo.dev/accounts/<name>`), not the robot user's or token's name.
- Tested: Test Connection route (wrong account, refused token, right account) and the build flow (14 tests).

## Fix (2026-11-19) — APK build: "No lockfile found in the project directory" at Upload to Expo
- EAS requires a lockfile so the cloud build installs exact versions. The install step's `package-lock.json` (from the cached `npm install`) is now copied into the app, with the app's name and version, before the upload; Expo then installs exactly the versions checked on the Studio server. The lockfile check is not skipped.
- Tested: the real install step on the generated CineQuick app (cached: 0 s, lockfile written) followed by `npm ci` on the result (547 packages, as EAS does); stand-in `eas` now refuses an upload without a lockfile, like the real one (14 tests).

## Fix (2026-11-19) — APK build failed at "Bundle JavaScript": Unable to resolve "@react-navigation/native"
- **Cause:** the shared `services/screenHost.js` imported `@react-navigation/native`, which Expo Router 58 no longer installs (it carries its own copy). Local checks did not bundle the app, so it showed only on Expo.
- **Fix:** the import is gone; the screen host uses Expo Router's `navigation` object (`navigation.reset(...)`, a plain "set params" action). Expo's Android bundling of the generated CineQuick app now passes (1,390 modules); with the old file it fails with the same message as on Expo.
- **New build step — check the app before upload:** Expo's JavaScript bundling runs on the Studio server (`expo export --platform android`, offline, ~15 s here) after the packages are installed. A broken import or missing package now stops the build in about a minute with the reason, instead of after the queue and a cloud build. `EXPO_SKIP_APP_CHECK=1` turns it off.
- **Generator guard:** the CineQuick, Food Order and Visitor Pass tests now check that every package imported by code the app loads (followed from `app/`, like the bundler) is in the generated `package.json`; the old import makes the test fail.

## Generated source for local testing (2026-11-19)
- **Project › Export Expo Project works again:** its server route (`/api/projects/:id/exports`) was no longer connected, so the button could not download. Anyone assigned to the project (Admin, Project Manager, Developer) can now download the generated source at any time, before any build, and run it locally: `npm install`, `npx expo start` (README in the ZIP).
- **Build monitor › Download source:** each APK build keeps the exact source it sent to Expo — the app, its `package-lock.json` and the Expo project link — as one ZIP per attempt (`EXPO_BUILD_SOURCE_DIR`, default `backend/data/build-sources`; `node_modules` never included). Admin and the project's PM can download it to rebuild or compare. Builds made before this version have no saved source.
- Tested: the project export route (assigned user downloads, others refused); the saved build source (contains `package-lock.json`, `app.json` with owner and Expo project id, the screens; no `node_modules`); the download route and `HasSource` (19 Expo / export tests).

## Increment 95 — External apps: build hand-written Expo apps to an APK (2026-11-19)
- **Admin › External Apps:** register an Expo app developed outside the Studio (name, Android package) and assign its Project Managers. The Admin menu no longer shows **Actions**, and the project page no longer shows the **Screens** tab or **Add Screen** for the Admin (they are Project Manager / Developer work).
- **Project Manager › External Apps › app:** upload a tested version as a ZIP (version label, what changed, "tested locally with Expo"). The ZIP is checked before it is kept — Expo app, registered Android package, npm or Yarn 1 lockfile, and no secrets (`.env`, keystores, Firebase / service-account files, keys, connection strings, URLs with passwords, JWTs). A refused ZIP is not stored and the page lists what to fix. `node_modules`, `.git` and build output are left out automatically. Versions can be downloaded again.
- **Request build** on a version with an APK profile from the app's `eas.json` (or the Studio's `studio-apk`). Same approval, **Build APK**, monitor, View Logs and Download source as Studio projects; Build Requests marks the row "External app" with its profile (no API choice, no Build ZIP).
- **Build:** the app's own lockfile is used (`npm ci` / Yarn 1); its resolved config (`app.config.js` too) is read with Expo's own reader and the Android package checked; the JavaScript is bundled before upload. An app already linked to an Expo project keeps its project and signing key (the Studio's robot user must have access to that account; otherwise the build stops before upload saying so). An unlinked app is built under the Studio account.
- **SQL** (script 01): `MobileCode_ExternalApp`, `MobileCode_ExternalAppManager`, `MobileCode_ExternalAppVersion`; `MobileCode_BuildRequest` gets `ExternalAppVersionID` and `EasProfile`, `ProjectID` becomes optional (exactly one of the two is set). Script 02: `MobileCode_ExternalApp_List_sp` / `_Save_sp` / `_Get_sp`, `MobileCode_ExternalAppVersion_Add_sp` / `_Get_sp`; build request create / list / start / history and Expo build list now handle external versions and their Project Managers. Re-run scripts 01 and 02.
- **Setup:** `EXTERNAL_APP_DIR` (default `backend/data/external-apps`) holds the uploaded versions: include it in backups. See `EXPO_EAS_IMPLEMENTATION.md` › External apps.
- **Fixes found while testing:** an `eas.json` profile using `extends` lost its parent's Android settings (an APK profile could look like an AAB one); a `Server=…;Database=…;User Id=…` connection string was not caught; `../` paths in a ZIP were hidden by the ZIP reader's clean-up; a refused Expo token message repeated "Update it in Admin".
- **Tested:** upload check and upload / download routes (11 tests: clean app, secrets by file and text, wrong package, pnpm / Yarn 2 refused, Yarn 1 accepted, unsafe path, rejected ZIP not stored, access); external build flow against the stand-ins (7 tests: own project kept without `eas init`, account the token cannot use stopped before upload, unlinked built under the Studio account with `studio-apk` added, Yarn 1 with `yarn.lock`, missing profile, `app.config.js` package mismatch, unlinked `app.config.js`, changed stored ZIP).

## Increment 96 — Generic API: each user's own token in the header (office API) (2026-11-20)
- **For APIs like the office generic API** (`POST https://tet.co.in/SIM/v1/executesp/`, header `Authtoken`, body `{"procedureName": "...", "parameters": {...}}`): every stored-procedure call of an app user now carries **that user's own token** in a header.
- **Execution Mode › Generic API › Per-user token:** header name (e.g. `Authtoken`) and an optional test user's token for Preview and Test call (encrypted, never shown again). The Example request now shows the header. Procedure name "Name only" and parameters as an object give the office body exactly.
- **Execution Mode › App sign-in:**
  - **Token column:** the login procedure returns the user's token from the company user table (e.g. `AuthToken`).
  - **Token procedure:** when that column is empty (no token yet), this procedure is called with the user ID to get one; login continues only with a token.
  - **Send user ID as / Send device ID as:** parameter names for the identity filled from the session (office API: `userid`, device ID empty = not sent). Existing projects keep `UserID` / `DeviceID`.
- **Security:** the token stays on the Studio server, encrypted with the user's session (`MobileCode_AppSession.ApiTokenEncrypted`), cleared at sign-out / device block. It is removed from the login result, so the app never receives it. The login call itself uses the project sign-in only. A user ID sent by the app is replaced by the signed-in user's.
- **SQL** (re-run 01 and 02): `MobileCode_ProjectAppLogin` + `TokenColumn`, `TokenOperationKey`, `UserIdParameter`, `DeviceIdParameter`; `MobileCode_AppSession` + `ApiTokenEncrypted`; `MobileCode_ProjectExecutionMode` + `TestTokenEncrypted`. Procedures updated: `MobileCode_ProjectAppLogin_Get_sp` / `_Save_sp`, `MobileCode_AppSession_Create_sp` / `_Validate_sp` / `_Revoke_sp`, `MobileCode_AppDevice_Block_sp`, `MobileCode_ProjectExecutionMode_Get_sp` / `_GetSecret_sp` / `_Save_sp`.
- **Tested** against a stand-in of the office API that checks `Authtoken` against a user-token table (9 tests): the sample work-permit call reproduced exactly (header and body), login with token, user without token (token procedure issues one), token cannot be issued, wrong password, old session without token, rotated token refused by the API, Preview with / without test token, old behaviour unchanged, header name checks. Existing session / Generic API tests unchanged (36 pass). The SQL scripts were not run on a SQL Server here.

## Fix (2026-11-20) — APK build: "eas init failed (stopped after 2 minutes)" at Link Expo project
- **Link Expo project** (`eas init`) now has 5 minutes instead of 2 (`EXPO_EAS_INIT_TIMEOUT_SECONDS`, 5 s – 30 min), and its output appears live in View Logs.
- When it prints nothing until the limit, the message now says what to check: the Studio server's connection to expo.dev / registry.npmjs.org (proxy, firewall). Press Build APK again: the app packages are already installed, so the next try reaches this step in about a minute. An external app linked once on a PC (`eas init`) skips this step.
- Build monitor: an external app's attempt shows "profile <name>" (its own eas.json profile), no longer "Development API" when the profile happens to be called `preview`.
- Generic API: a sign-in refusal (HTTP 401 / 403 or "Please authenticate") is reported as such, with the header names sent and what to set, instead of the missing-parameter hint.
- Tested: build flow tests (25), including an `eas init` that never answers.

## Build APK again: skip what already passed (2026-11-20)
- **Bundle check:** when the exact same app source (files, lockfile, profile env) already passed in an earlier build, it is not run again ("The app bundles (passed for this exact source in an earlier build)").
- **Link Expo project:** the Expo project ID of `@account/slug` from an earlier successful `eas init` is reused, so `eas init` (the slow, network-heavy step) is not run again ("Linked to Expo project … (…, from an earlier build)").
- Together with the package cache, a retry after a failure before upload now goes almost straight to the upload. Failures on Expo's side (queue, Gradle) still upload again: EAS needs the app each time.
- **Safe:** small marker files in `EXPO_BUILD_MEMORY_DIR`; a changed source runs the check again; if an upload with a remembered link fails, the link is forgotten and the next try links afresh (the message says so).
- Tested: retry after an upload failure (no bundle check, no `eas init`, only the upload), remembered link forgotten after a failed upload (27 build tests).

## Fix (2026-11-21) — Build status after the Studio was off; Refresh asks Expo; Cancel on an ended build
- **Start a build and shut down:** the build continues on Expo. When the Studio starts again, the monitor asks Expo within seconds (not after the first round) and records the result: APK ready with its link, or the failure reason.
- **Refresh** on the build monitor now asks Expo immediately for a running build (and records APK ready / failure), instead of only re-reading the Studio's last saved state. If Expo cannot be asked, it shows why.
- **A failed status check is visible:** the reason is written once to View Logs ("Could not get the build status from Expo …"), not only to the server console; the build keeps being checked every 15 s.
- **Cancel on a build that already ended on Expo** no longer gives HTTP 500 ("Build with status finished cannot be canceled"): its real result is recorded and shown.
- Tested: build finished while unchecked (Refresh records the APK), cancel on a finished build, Expo unavailable (reason shown once, build kept), 30 build tests.

## Increment 97 — Installed apps call the Generic API directly, with each user's own token (2026-11-21)
- **Execution Mode › Generic API › Installed apps call the Generic API directly:** the exported app calls the office API (`.../executesp`) itself, with no Studio server at run time.
- **Login on the phone:** the login procedure answers with the user's token (token column), or the token procedure issues one. The app keeps user ID and token in secure storage and never shows the token to the screens.
- **Every call:** `Authtoken: <user's token>` and the user ID (`userid`) in the office body format `{ "procedureName": ..., "parameters": {...} }`. The screen cannot send another user ID.
- **Token refused** (401 / 403 / "Please authenticate"): back to the login screen. Logout clears the sign-in on the phone.
- **Nothing secret in the APK:** `app.json` gets addresses, field names and column names only. The shared project key and the test token stay on the Studio server; the login call is sent without them.
- **Export check:** a token header without an App sign-in token column is refused at export (it would sign users in and then fail every call).
- No SQL change (the setting is part of the Generic API mapping).
- **Tested:** the app's `directApi.js` against a stand-in of the office API (5 tests: login keeps and hides the token, the work-permit call with the exact header and body, token procedure for a user without a token, token not issued, wrong password, call before sign-in, rotated token back to login, other formats); CineQuick export with direct settings (app.json content, no secrets, every import installed, export refused without token column). Generator 132 pass (17 old failures: missing samples/), backend unit unchanged, Studio 103.
- Docs: the "Where Generic API calls go" heading of EXECUTION_MODE_README.md, lost in Increment 96, is back.

## Increment 98 — Build variables: the API token for the APK, kept in the Studio (2026-11-21)
- **Build variables** card on the external app page and on Project › Execution Mode (Admin / the app's Project Managers): name + value, e.g. `EXPO_PUBLIC_API_AUTH_TOKEN` = the office API token. The value is stored encrypted and never shown again.
- **Build APK** adds them to the chosen `eas.json` profile's `env` on the Studio server, so the app reads `process.env.EXPO_PUBLIC_API_AUTH_TOKEN` (as the BookTicket app's `apiClient.js` does) and sends `Authtoken`. Nothing in the uploaded ZIP and nothing to set on expo.dev.
- Values are added after the build source is saved: not in Download source, not in View Logs (names only: "Build variables added: EXPO_PUBLIC_API_AUTH_TOKEN (values not shown)").
- Note: an `EXPO_PUBLIC_` value is part of the APK and the same for every user — fine for now; the per-user login token (Increment 97) is the long-term route.
- **SQL** (re-run 01 and 02): table `MobileCode_BuildVariable`; procedures `MobileCode_BuildVariable_CheckAccess_sp`, `_List_sp` (names only), `_Save_sp`, `_Delete_sp` (audited), `_GetForBuild_sp` (build step only).
- **Tested:** routes (encrypted storage, value never returned, bad / reserved names refused); external app build with the token: it reaches the build profile env, not the saved source or the logs. Build tests 29 pass, Studio 103.
