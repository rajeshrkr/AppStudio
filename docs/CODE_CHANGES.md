# Code changes (files changed after download)

Real projects often need a hand change after **Export Expo Project**: a tweak in a screen's logic file, a helper, a
new package. **Code Changes** lets a Studio project carry those changes, so the APK is built from the Studio app plus
the tested changes (no need to upload the app as an External App).

## Flow

1. **Download** the app (Project › Export Expo Project). A developer changes it and tests with Expo Go.
2. **Upload** (Project Manager, Project › **Code Changes**): a ZIP with the changed files at their place in the app
   (e.g. `screens/permits.logic.js`), or the whole tested folder without `node_modules`. Include
   `mobilecode.manifest.json` from the download. **Check** shows what will be kept; **Save** keeps it.
3. **Request the build** as usual. The request keeps these changes; the Admin sees them (files, packages, a download of
   the changed files) in **Build Requests** before approving.
4. **Build APK / Build ZIP**: the Studio generates the app from the designs, puts the changes on top, checks it bundles
   and builds. The build log lists every changed file and package.

The changes stay with the project for every later build and download, until removed or replaced by a new upload.
A download (Export Expo Project) includes them, with `CODE_CHANGES.md` listing what was added.

## What is kept

| In the upload | Kept? |
|---|---|
| A file that differs from the Studio's (same path) | Yes, **Changed** |
| A file the Studio does not create (new helper, image, …) | Yes, **Added** |
| A file the same as the Studio's (also with Windows line ends) | No (not a change) |
| `package.json` | Only added or changed package versions; listed for the Admin's approval. Removing a package is not supported. |
| `app.json`, `eas.json` | No: the Studio manages app name, package, version and build profiles (change them in the project settings) |
| `package-lock.json`, `node_modules`, `.expo`, `android`, `ios`, `dist`, `.git`, logs, `.env*` | No |
| A file with what looks like a secret (key, token, password) | The upload is refused |

Limits: ZIP up to 30 MB, 500 changed files. Compared with the downloaded app when the ZIP has its
`mobilecode.manifest.json`; otherwise with the Studio app as it is at upload time.

## Conflicts

A changed file was made on the Studio's file of that moment. If the Studio's file is different now (the screen was
redesigned, removed, or the Studio now creates a file that was added by hand), it is a **conflict**:

- the Code Changes tab marks it; **a build cannot be requested** and a build of an earlier request stops;
- a download leaves the conflicting change out (the Studio's file is used) and lists it in `CODE_CHANGES.md`.

Resolve by downloading again and redoing the change (then upload), or **Keep my version** (the changed file is used
again, now counted as made on the Studio's current file).

## Who

| | Project Manager | Admin | Developer |
|---|---|---|---|
| See the Code Changes tab | Yes | Yes (read only) | No |
| Upload, remove, keep my version | Yes | No | No |
| See and download a request's changes | Yes | Yes | No |

## Server

- Database: `MobileCode_ProjectCodeChangeSet`, `MobileCode_ProjectCodeChangeFile`, `MobileCode_BuildRequest.CodeChangeSetID`
  (sql/01); `MobileCode_CodeChange_Save_sp`, `_Get_sp`, `_Remove_sp`, `_Resolve_sp` and the build request procedures (sql/02).
- Files: a ZIP of only the changed files per upload in `CODE_CHANGE_DIR` (default `backend/data/code-changes/<projectId>/`),
  checked against its SHA-256 before every build.
- API: `/api/projects/:projectId/code-changes` (`GET`, `POST /preview`, `POST`, `DELETE`, `POST /resolve`, `POST /download`,
  `GET /sets/:setId`).
