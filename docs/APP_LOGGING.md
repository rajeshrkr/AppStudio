# App logging and debugging

Every app built by the Studio is logged on the **Studio server**, in Direct SP and Generic API mode alike.
Each entry carries the app's **project ID**; the server keeps it only for a real project. App Monitor shows it all.

## What is logged, and by whom

| What happened | Logged by | Shown in App Monitor as |
|---|---|---|
| A call reached the Studio server (Direct SP runs the procedure, Generic API forwards it to the company API) | The Studio server, as the call is answered | Source **Server**: path, HTTP status, time, error message |
| A call never reached the server (no network, server down, no answer in time) | The app, sent later | Source **App**: *No connection* / *Time-out* |
| A JavaScript error nobody handled | The app, sent later | Source **App**: *App crash* |
| A screen could not be drawn | The app, sent later | Source **App**: *Screen error* (the user sees "Something went wrong" and *Try again*) |

The company API's own log (Generic API mode) is not needed: every call the app makes reaches the Studio server first,
and what never reaches it is sent by the app.

## How the app sends its entries

- Kept in a small file on the phone (`services/appLogStore.js`), so nothing is lost offline; sent in the background to
  `POST /api/app/<projectId>/logs` on the Studio server (`services/appLog.js`). The app never waits for it.
- Sent shortly after the error, when the app starts and when it comes back to the foreground. If the server cannot be
  reached: again later (30 s, doubling up to 10 min). At most 200 entries and 7 days are kept on the phone.
- The user's error message ends with a reference, e.g. `Unable to reach the server. Check your connection. (Ref: 3F9A21C7)`.
  Type it in App Monitor's **Correlation ID / Ref** filter.

## What the Studio server accepts

- Only for a project that exists, is not deleted and is not **Inactive** (Draft projects may log while they are being
  tested). When the project has an Android package, the app's package must match. Checked with
  `MobileCode_AppLog_CheckProject_sp` (cached for a minute).
- At most 50 entries per upload and 30 uploads a minute per client (`RATE_LIMIT_APP_LOG_PER_MINUTE`).
- Only these fields: kind of error, time, screen, message (300 characters), call path, duration, reference, app version,
  environment, platform. Anything else in the request is dropped. Never: what was typed into fields, parameter values,
  tokens or passwords. The signed-in app user is taken from the app session on the server, not from the app.
- An entry sent twice (a retry after a lost reply) is written once.
- Stored with App Monitor's other entries (`logs/AppMonitor/Project_<id>/`), removed after `RNLCS_LOG_RETENTION_DAYS`.

## Call details: request and response (App Monitor › Details)

Every app call that runs a stored procedure (Direct SP, or through the Generic API, from an installed app or from
Preview) keeps its **request and response**, captured on the server (the app cannot skip or change it):

| | Development | Other environments |
|---|---|---|
| Parameters and their values | Always | Always |
| Results (rows, output parameters, return value) | Always | Only while **Full capture** is on; otherwise the row counts |
| Error code and message | Always | Always |

- **Full capture**: App Monitor › *Call details* › Start full capture, for 15 minutes to 24 hours, for every app user
  or one (e.g. `E1001`). It stops by itself. Admin or the Project Manager starts and stops it; every change is audited.
- **Masked before storing**: names containing password, pwd, OTP, MPIN, token, secret, API key, authorization,
  Aadhaar, CVV, card / account number, signature, and the names PIN, PAN, UID, AccNo; plus the project's own fields
  (*Edit project fields*, e.g. `MobileNo, Salary`). They show as *masked*.
- **Sizes**: first 50 rows of each result set (the total is shown), long text cut at 2000 characters, at most 64 KB per
  call.
- **Kept** in `logs/AppMonitor/Project_<id>/calls/`, deleted after `RNLCS_CALL_CAPTURE_RETENTION_DAYS` (default 7, never
  longer than the log lines). The log line only says that details exist (`captured`) and which procedure ran.
- **Who sees them**: the project's Admin and Project Manager; a Developer only their own calls.
- App sign-in (user name and password) is never captured.

Settings: `MobileCode_ProjectLogSetting` (sql/01), `MobileCode_ProjectLogSetting_Get_sp` / `_Save_sp` (sql/02).
Code: `backend/src/shared/logging/callCapture.js` (masking, sizes), `features/appLog/callRecorder.js`,
`GET /api/monitor/calls/:correlationId`, `GET|PUT /api/monitor/capture-settings/:projectId`.

## Debugging, step by step

| Stage | Where to look |
|---|---|
| Designing | Preview in the Studio; App Monitor (Source Server) |
| Testing on a phone (Expo Go) | Metro console: every action step and data call; App Monitor |
| Installed APK | App Monitor, both sources; **Details** of a call shows its parameters (and results with Full capture); for a connected phone also `adb logcat` |
| A user reports a problem | Ask for the **Ref** in the message; search it in App Monitor |
