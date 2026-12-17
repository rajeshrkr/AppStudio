# Android APK build with Expo EAS (Increment 93)

The Studio builds an installable Android APK of a project on Expo's build service (EAS) and follows the build until
the APK is ready. Builds run in Expo's cloud: the Studio server needs no Android SDK, Java or Gradle.

## One-time setup

1. **Expo account.** Create an account (or organisation) on https://expo.dev. Under Account settings › Access tokens,
   create a token (a robot user's token is best for a shared server).
2. **Studio server.**
   - Node.js 20.18 or later. `npm install` in `backend` also installs the EAS command-line tool (`eas-cli`); no global
     install is needed.
   - Set `EXPO_TOKEN_ENCRYPTION_KEY` to 64 hexadecimal characters (32 random bytes), for example
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep it: changing it makes the saved
     token unreadable (save it again in step 4).
   - The server must reach `api.expo.dev`, `expo.dev`, Expo's storage (Google Cloud Storage) and the npm registry
     (`registry.npmjs.org`, or your company's npm mirror) over HTTPS.
3. **Database.** Run SQL scripts 01 and 02 (new columns on `MobileCode_ExpoBuild`, procedures
   `MobileCode_ExpoSettings_Get_sp` / `_Save_sp`, `MobileCode_ExpoBuild_Create_sp` / `_Update_sp` / `_List_sp` / `_ListActive_sp`).
4. **Studio.** Admin › Expo Build Settings: enter the Expo account name and the token, Save, then Test Connection.

Nothing else is set up by hand: the first build creates the Expo project `@<account>/<slug>` and Expo creates and keeps
the Android signing key (keystore). Later builds use the same project and key, so a new APK installs over the old one.

## Building

1. The Project Manager completes the application (Development Status) and requests a build.
2. The Admin approves the request, picks the API the app will use (**Development** or **Testing**) and presses **Build APK**.
3. The build monitor opens and follows the build:

| Step | Where | What happens |
|---|---|---|
| Prepare app source | Studio server | the app is generated (same as Build ZIP) into a temporary folder, and its packages are installed: EAS loads `app.json`'s plugins (expo-router) to read the app. The first build of an app version runs `npm install` (a few minutes); later builds reuse the cached packages (`EXPO_NPM_CACHE_DIR`, default `<temp>/studio-eas-packages`). The packages are never uploaded: Expo installs them again in the cloud. |
| Prepare app source (check) | Studio server | Expo's own JavaScript bundling for Android runs here first (`expo export`, offline, about a minute). A broken import or a missing package stops the build with the reason before anything is uploaded. `EXPO_SKIP_APP_CHECK=1` turns it off. |
| Link Expo project | Studio server | `eas init` links it to `@<account>/<slug>` (created the first time) |
| Upload to Expo | Studio server | `eas build --no-wait` uploads it; Expo creates the signing key the first time |
| Wait in queue | Expo | position in the queue and estimated wait |
| Build on Expo | Expo | current step (Install dependencies, Prebuild, Building the APK (Gradle), ...) and the last log lines |
| APK ready | Expo | Download APK link and a QR code to install it on a phone |

- The server checks Expo every 15 seconds (`EXPO_MONITOR_SECONDS`); the monitor page refreshes every 5 seconds.
- Each step is also written to **View Logs**. **Open on Expo** opens the full build log on expo.dev.
- **Cancel build** (Admin) stops it before the upload, or cancels it on Expo.
- A failed build shows Expo's reason, the failed step and the last log lines; the Admin can **Build APK again**.
- The monitor reads running builds from the database, so it carries on after a Studio restart. A build that was still
  being prepared when the server stopped is closed after 30 minutes; a build with no result after 4 hours
  (`EXPO_BUILD_MAX_HOURS`) is closed as failed.

## Security

- The Expo token is stored encrypted (AES-256-GCM) through stored procedures and is used only on the Studio server: as
  `EXPO_TOKEN` for the `eas` process and as a bearer header to Expo's API. It is never put in the app, the logs or an
  error message.
- The exported app contains no database credentials or secrets (as for Build ZIP).
- The APK is hosted by Expo (signed link from Expo); the Studio stores only the link.

## Settings (environment variables, all optional except the key)

| Variable | Default | Meaning |
|---|---|---|
| `EXPO_TOKEN_ENCRYPTION_KEY` | — (required) | 64 hex characters, encrypts the saved token |
| `EXPO_MONITOR_SECONDS` | 15 | how often running builds are checked |
| `EXPO_BUILD_MAX_HOURS` | 4 | a build with no result after this is closed as failed |
| `EXPO_MONITOR_DISABLED` | — | `1` turns the monitor off (for a second Studio server on the same database) |
| `EAS_CLI_PATH` | bundled eas-cli | another copy of the EAS command-line tool |
| `EXPO_BUILD_MEMORY_DIR` | `<temp>/studio-eas-memory` | what earlier builds proved (bundle check per exact source, Expo project ID per account/slug) so a retry skips it; small files, safe to delete |
| `EXPO_EAS_INIT_TIMEOUT_SECONDS` | 300 | time limit of the Link Expo project step (`eas init`); its output is shown live in View Logs |
| `EXPO_NPM_CACHE_DIR` | `<temp>/studio-eas-packages` | where the app packages are kept between builds (safe to delete; the next build installs again) |

## Tested

- Start to APK link against stand-ins for the EAS tool, Expo's API and the database, with the real CineQuick export
  (`backend/tests/unit/expoBuildFlow.test.js`): success, Gradle failure, cancel in queue, cancel before upload, a failing
  `eas` step (output shown, token hidden), restart while preparing, settings missing.
- The Studio page driven in a browser against the same stand-ins (queue, build steps, APK ready with QR, failure, cancel).
- **Not yet run against the real Expo service** (not reachable from the development environment). The first real build
  is the final check: watch View Logs; any `eas` error is shown with its output.

## External apps (Increment 95)

Expo apps written by hand, outside the Studio, built to an APK through the same approval, build and monitor flow.

1. **Admin › External Apps › Register app:** name, Android package (must match `android.package` in the app's
   config) and the Project Managers who own it.
2. **Project Manager › the app › Upload a version:** a ZIP of the project folder (max 50 MB, `node_modules` and build
   output are left out automatically), a version label, and "I tested this version locally with Expo". The ZIP is read
   as data and checked before it is kept:
   - an Expo app (`expo` in `package.json`, `app.json` or `app.config.js`) with the registered Android package;
   - npm (`package-lock.json`) or Yarn 1 (`yarn.lock`); pnpm, bun and Yarn 2+ are refused for now;
   - **no secrets**: `.env` files with values, keystores / certificates, `google-services.json`, `credentials.json`,
     service-account keys, and private keys, AWS keys, database connection strings, URLs with a password, JWTs or live
     payment keys in the code. A refused ZIP is not stored; the page lists what to fix.
   Accepted ZIPs are kept in `EXTERNAL_APP_DIR` (default `backend/data/external-apps/<app>/<sha256>.zip`, git-ignored)
   and checked against their SHA-256 each time they are used. Download ZIP gives back the stored copy.
3. **Request build** on a version: choose an APK profile from the app's `eas.json`, or the Studio's own `studio-apk`
   profile (added to `eas.json` at build time). The Admin approves and presses Build APK on Build Requests, as for
   Studio projects (no API choice and no Build ZIP for external apps: the profile decides).
4. **The build:** unpack the stored version › install with the app's own lockfile (`npm ci`, or Yarn 1 through
   `npm exec`, no global Yarn) › read the resolved config with Expo's own reader (`expo config`, so `app.config.js`
   works) and check the Android package › bundle the JavaScript (as for Studio apps) › Expo project › upload.
   - **Already linked** (`extra.eas.projectId`): the app keeps its own Expo project and signing key, so the APK
     installs over earlier ones. The Studio's token must be able to use that account: add the Studio's robot user to it
     on expo.dev, or the build stops before upload with that instruction.
   - **Not linked:** built under the Studio account (`eas init`, new project and signing key). An unlinked app that has
     only `app.config.js` is refused (there is no file to write the project id to): link it once with `eas init`.
5. Monitor, View Logs and Download source work as for Studio builds.

| Variable | Default | Meaning |
|---|---|---|
| `EXTERNAL_APP_DIR` | `backend/data/external-apps` | where uploaded versions are kept (back it up) |

## Build variables (Increment 98)

Values a build needs that must not be in the app source, e.g. the company API token `EXPO_PUBLIC_API_AUTH_TOKEN`.

- **Where:** External Apps › the app › **Build variables**, or Project › Execution Mode › **Build variables** (Studio projects). Admin or the app's Project Managers.
- **Stored** encrypted on the Studio server (`MobileCode_BuildVariable`, AES-256-GCM with `RNLCS_DATASOURCE_ENCRYPTION_KEY`). A saved value is never shown again; only the name, date and who set it.
- **At build time** the Studio adds them to the `env` of the chosen `eas.json` profile, after the build source was saved: the values are in neither **Download source** nor **View Logs** (View Logs lists the names). EAS passes them to the cloud build.
- `EXPO_PUBLIC_` names are readable in the app (`process.env.EXPO_PUBLIC_...`) and therefore inside the APK; other names are available to the build only (app config).
- Names: capital letters, digits and `_`. `EAS_*`, `EXPO_TOKEN`, `EXPO_PUBLIC_APP_ENV`, `NODE_*`, `NPM_*`, `CI`, `PATH` are refused.
- For local testing with Expo Go keep the value in a `.env` on the PC; do not put it in the uploaded ZIP (the upload check refuses `.env` files with values).

