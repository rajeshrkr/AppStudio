# Project assets (Data › Assets)

Pictures for the app: icons, logos, images, backgrounds and placeholders. Like the allowed stored procedures, the
**Project Manager provides them** and **developers use them** in the Screen Designer.

## One format, fixed sizes

Every upload (PNG, JPG or WebP, up to 5 MB) is converted on the Studio server and only the converted file is kept:

| Category | Stored as |
|---|---|
| Icon | WebP, **192 x 192** (square, transparent padding), lossless; the upload must be at least 96 x 96 |
| Logo | WebP, up to 512 x 512 |
| Image | WebP, up to 1280 px on the longer side |
| Background | WebP, up to 1920 px on the longer side |
| Placeholder | WebP, up to 512 x 512 |

Photos are turned upright and their metadata (camera, GPS location) is removed. Pictures are never enlarged, except
icons (always 192 x 192). Typical results: an icon 2-6 KB, a photo 50-200 KB.

## Names (keys)

The name the Project Manager gives ("Home icon") becomes the asset's **key** (`home_icon`): lower case letters, digits and
`_`, unique in the project. The design stores `resource:home_icon`; the generated app packages
`assets/resources/home_icon.webp` and lists it in `services/resources.js`.

## Project Manager

- **Upload**: name, category, picture. The result (size, KB) is shown.
- **Replace**: a new picture for the same asset; screens that use it show the new picture (no screen change needed).
- **Remove**: refused while a screen uses the asset (the card shows *Used by …*).
- **Convert to WebP**: uploads made before this version (kept as uploaded, without a key) are converted in one go.
- The resource folder is under `STUDIO_RESOURCE_ROOT` (Project Settings › App Settings path, unchanged).

## Developer

Image **Picture**, Screen settings **Background image** and the animated landing **Logo** are chosen from the project's
assets (thumbnail grid). There is no address field any more: a picture that changes per record (an employee photo) is
bound to a data source instead. Designs saved earlier with an https address still work; the Inspector suggests choosing
the picture from Project Resources.

## Generated app

Only the assets the screens (and the landing logo) use are packaged. An asset that is missing in Project Resources
stops the export with *"Home: the picture "home_icon" is not in Project Resources"*. `mobilecode.manifest.json` lists the
packaged assets (`assets`). The APK needs no Studio access for them.

## Technical

- Conversion: `backend/src/features/projects/assetProcessor.js` (sharp 0.34.5). Routes:
  `backend/src/features/projects/projectResourceRoutes.js` (`/api/projects/:id/resources`, `PUT /:resourceId` replace,
  `POST /convert`). Files: `resourceStore.js`; export reads them in `designService.getProjectDesignData` (`resources`).
- Rules and references (shared): `generator/app-template/shared/resourceRefs.js`. App: `services/resources.js`
  (generated), Studio: `services/resources.web.js` (pictures loaded from the server, signed in).
- Database (sql/01, sql/02): `MobileCode_ProjectResource` gains `ResourceKey`, `Width`, `Height`, `UpdatedAt`,
  `UpdatedBy` and a unique key per project; `MobileCode_ProjectResource_Add_sp` / `_Replace_sp` / `_List_sp` / `_Get_sp`.
- Install: `npm install` in `backend` (adds `sharp`; prebuilt for Windows and Linux x64), then run sql/01 and sql/02.
