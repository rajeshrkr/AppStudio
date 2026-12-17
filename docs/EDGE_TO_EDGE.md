# Generated apps: phone bars and keyboard (Android edge to edge)

Since Expo SDK 54, Android apps always draw **edge to edge**: behind the status bar at the top and the phone's
navigation bar (back / home / recents, or the gesture bar) at the bottom. Generated apps handle this:

| Problem seen on phones | What the generated app does |
|---|---|
| Black strip at the bottom now and then (screen changes, keyboard, rotation, back from background) | The window behind the screens is the theme background: `app.json` `backgroundColor` (applied by `expo-system-ui`), set again when the app starts (`SystemUI.setBackgroundColorAsync` in `app/_layout.jsx`), and the app's root view has it too |
| Toast / error message under the navigation bar | Toasts sit above it (`MessageHost`, `components/useInsets.js`); dialogs keep clear of both bars |
| Bottom menu (Container docked **Bottom**) under the navigation bar | The fixed bottom area gets the navigation bar's height as extra space below it |
| Last fields / buttons of a long screen under the navigation bar | Scrolling content ends above it |
| Dropdown list sheet under the navigation bar | The sheet keeps clear of it |
| Keyboard covers the field being typed in | `KeyboardAvoidingView` (padding) around the app and around pop-ups (e.g. a dropdown's search box) |

No screen design changes: rebuild the app to get it. The Studio preview has no phone bars, so it looks the same as
before there (`components/useInsets.web.js` gives zero space). New dependency: `expo-system-ui` (~58.0.7).
