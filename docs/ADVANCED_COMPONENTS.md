# Advanced components

Components in the palette group **Advanced Components** that use the phone's hardware or native libraries.
Each one is added to an app (with its package and Android permission) only when a screen uses it.

## Map

A Google map with markers.

| Where | What it shows |
|---|---|
| Installed app (Android) | Google Maps (`react-native-maps` 1.29.11, Expo SDK 58) |
| Screen designer canvas | A still picture of the map with the markers (OpenStreetMap tiles), so the component can be selected and dragged |
| Preview | The same OpenStreetMap view, interactive: drag, zoom, tap a marker, tap the map |

### Properties

| Property | Meaning |
|---|---|
| Label | Text above the map |
| Markers | Design-time sample. In the **Data** tab, fill `markers` from a stored procedure: one row per place |
| Latitude / Longitude / Title / Subtitle / Colour column | Column names in those rows (any case). Colour: `red`, `green`, `blue`, `orange`, `purple`, `grey` or `#RRGGBB` |
| Open around all markers | On: the map opens (and moves when new rows arrive) so every marker is visible. Off: centre latitude / longitude and zoom |
| Show my location | Blue dot and "my location" button; asks for the location permission (turn on **Location** in Project › App Settings) |
| Map type | standard, satellite, hybrid |
| Height | In pixels |

Rows without a valid latitude / longitude are skipped. Actions can change `markers`, `latitude`, `longitude`,
`zoom` and `visible` (Set property).

### Events

| Event | Event data (Value › Event data) |
|---|---|
| When a marker is pressed (`onMarkerPress`) | `row` (the marker's row from the procedure, e.g. `row.SiteID`), `index`, `latitude`, `longitude`, `title` |
| When the map is tapped (`onMapPress`) | `latitude`, `longitude` (e.g. to pick a location) |

### Google Maps key (needed for the APK)

The key is **not** in the app source or the export. Add it once per project:

1. In Google Cloud, create an API key with **Maps SDK for Android** enabled. Restrict it to Android apps:
   your app's package name (Project › App Settings) and the signing certificate SHA-1 (expo.dev › project ›
   Credentials › Android).
2. Studio: **Project › Execution Mode › Build variables** (or the external app page): name
   `GOOGLE_MAPS_API_KEY`, value: the key.
3. Build APK. The build writes the key into the Android config on the Studio server, after the build source was
   saved (not in Download source; View Logs shows only the name).

Without the key, Build APK stops before the upload with this instruction (otherwise the map would be grey in the
APK). Testing with **Expo Go** needs no key.
