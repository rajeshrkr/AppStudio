# Plugins (Data › Plugins)

Device features from Expo packages that any event can use, the way OutSystems uses Forge plugins.

| Group | Plugin | Methods | Packages (SDK 58) | Preview |
|---|---|---|---|---|
| Files & media | Image Picker | Take photo, Choose from gallery | expo-image-picker, expo-image-manipulator | file chooser |
| | Document Picker | Choose document (PDF / pictures / Office / any; size limit; base64) | expo-document-picker | file chooser |
| | PDF, Print & Share | Make PDF (from HTML), Print, Share file | expo-print, expo-sharing | HTML in a new tab / browser print / sample |
| | Save to Gallery | Save picture | expo-media-library | download |
| People & security | Contacts | Choose contact (name, phone, last 10 digits, all numbers, e-mail) | expo-contacts | sample contact |
| | Biometric Check | Confirm it is you (fingerprint / face / PIN), Check if available | expo-local-authentication | always confirmed |
| | Block Screenshots | Block, Allow | expo-screen-capture | nothing |
| Device | Device Info | Read device info (brand, model, OS, app version, device ID) | expo-device, expo-application | sample values |
| | Network Status | Continue only when online, Read network status | expo-network | browser online flag |
| | Clipboard | Copy text, Read copied text | expo-clipboard | browser clipboard |
| | Vibration | Vibrate (success, warning, error, light, medium, heavy) | expo-haptics | phone browsers only |
| | Keep Screen On | Keep screen on, Let screen sleep, Full brightness, Normal brightness | expo-keep-awake, expo-brightness | wake lock |
| Productivity | Calendar | Add to calendar (system screen, no calendar permission) | expo-calendar | checks the values |
| | Speak Text | Speak (English and 8 Indian languages), Stop | expo-speech | browser speech |

Results of phone-only features in Preview carry `simulated: true`.

Also new in **Open link**: kind **UPI payment** (UPI ID, payee name, amount, note) opens the phone's UPI apps
(`upi://pay?...`). The app cannot see whether the payment went through: confirm payments on the server before giving
value.

## Why a fixed list

A plugin adds native Android code, so its package, its version (matching Expo SDK 58) and its `app.json` settings
must be right before the APK is built, and every plugin adds permissions. The list is therefore written and checked
by the Studio team in `generator/app-template/shared/pluginCatalog.js` - no free "type an npm package" box, no hand
code in the APK.

## Project Manager

Data › **Plugins** shows every plugin as a card: what it does, its methods, its packages, the screens that call it.

- Turn a plugin **on** for the project (switch). Turning it **off** is refused while a screen still calls it.
- **Permission messages**: the text the phone shows when it asks (camera, photos). Empty = the default text.
  `$(PRODUCT_NAME)` becomes the app name. `< > { }` are not allowed.

## Developer

In **Actions**, add the step **Call plugin** (group *Device (plugins)*), on a button press or any other event. Fixed
settings (switches, lists, numbers) and **screen values** (text, a component, a variable or a formula: the text to copy,
the PDF's HTML, the event title, …) depend on the method. The result variable gets the fields listed under *What a step
gets back* on the Plugins screen. Example, Image Picker:

| Setting | Meaning |
|---|---|
| Plugin / Do | e.g. Image Picker › Take photo, or › Choose from gallery |
| Largest side (px) | 320–4096, default 1280: bigger photos are made smaller (fast upload over mobile data) |
| Quality | Low / Medium / High (JPEG) |
| Let the user crop | with crop shape Free, 1:1, 4:3, 16:9 |
| Include the picture as base64 text | to send it to a stored procedure |
| Allow several pictures / At most | gallery only, 1–20 |
| Save the result to | an object variable, e.g. `photo` |
| Show the reason when it fails | e.g. "Camera permission is off …" |

The result variable gets `uri` (use `vars.photo.uri` as an Image source), `fileName`, `mimeType` (`image/jpeg`),
`width`, `height`, `size` (bytes) and `base64` (when switched on). With several pictures it also has `files`, a list
with the same fields.

**Branches**: *Then* when a picture was taken or chosen; *If it fails* when the user cancelled (no message) or it
failed (message, unless switched off).

**Sending the picture**: pass `vars.photo.base64` as a parameter of an allowed stored procedure (Call & check), e.g.
`@InvoiceImage NVARCHAR(MAX)`, with `vars.photo.fileName` and `vars.photo.mimeType`. Keep *Largest side* at 1280 or
less: a 1280 px JPEG is about 100–300 KB. The same allowlist rules as every other procedure apply.

**Preview**: the step opens the browser's file chooser; the picture is resized the same way and shown on the screen.

## Android permissions

Some Expo packages add Android permissions the app does not need (Expo applies the Calendar and Brightness settings even
without an entry). The generator lists them in `app.json` → `android.blockedPermissions`, so the APK does not ask for
them: calendar read/write (the system "add event" screen needs none), `WRITE_CONTACTS` (only the chosen contact is read),
`WRITE_SETTINGS` (app brightness only), extra media permissions, and `RECORD_AUDIO` (Image Picker). Checked with
`expo prebuild`: these appear as `tools:node="remove"` in the AndroidManifest.

## Generated app

- Only plugins that a screen calls are packaged: their packages (`expo-image-picker ~58.0.10`,
  `expo-image-manipulator ~58.0.16`), their `app.json` entry and their adapter (`services/plugins/<key>.js`).
  `services/plugins.js` lists them. `mobilecode.manifest.json` lists them under `plugins`.
- Image Picker in `app.json`: the camera message only when a screen takes photos; the microphone permission the package
  adds by default (`RECORD_AUDIO`) is switched off. The plugin's entry replaces the one File Upload adds.
- A screen calling a plugin that is off stops the export: *"Invoice: the plugin "Image Picker" is not turned on for
  this project (Data › Plugins)."*

## Adding a plugin (Studio team)

1. Add it to `PLUGINS` in `shared/pluginCatalog.js` (packages with SDK 58 versions from expo's
   `bundledNativeModules.json`, settings, methods with inputs and outputs). Check the package's API: several SDK 58
   packages throw at run time on their older functions (e.g. `Contacts.presentContactPickerAsync`).
2. Write `services/plugins/<key>.js` (app) and `services/plugins/<key>.web.js` (Studio Preview; a "simulate" result when
   the browser cannot do it), and import it in `services/plugins.web.js`.
3. If it needs `app.json` settings or adds permissions it should not, add it to `PLUGIN_APP_CONFIG` in
   `projectGenerator.js` (`entry`, `blocked`), and run `expo prebuild` on a test app to check the AndroidManifest.
4. Tests in `generator/tests/plugins.test.js`.

## Technical

- Database (sql/01, sql/02): `MobileCode_ProjectPlugin` (ProjectID, PluginKey, IsEnabled, SettingsJson);
  `MobileCode_ProjectPlugin_List_sp`, `MobileCode_ProjectPlugin_Save_sp` (audited).
- API: `GET /api/projects/:id/plugins`, `PUT /api/projects/:id/plugins/:pluginKey` (Project Manager) -
  `backend/src/features/projects/projectPluginRoutes.js`. Export: `designService.getProjectDesignData` → `plugins`.
- Studio: `features/plugins/` (page), `shared/plugins/useProjectPlugins.js`, step editor in `StepPanel.jsx`.
