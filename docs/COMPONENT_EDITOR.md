# Component editor (built-in components)

Admin › Component Library › **Edit** on a built-in component. It replaces the earlier "Component definition"
(Visual Designer / JSON Import) panel, which only stored a description that nothing used.

One screen: the settings on the left, a **Live preview** on the right (the same React Native code as the designer
canvas, phone width 320 / 360 / 420) that updates while typing, and the Code below (Show / Hide). The Library shows
every component as a card with its picture, plus a search box.

## What can be changed

| Tab | What | Where it takes effect |
|---|---|---|
| **Properties** | For each standard property: label, default for new components, hidden in the Inspector, choices of a list property | Designer (Inspector, new components), design check, app |
| **Added properties** | New properties: name (camelCase), label, type (Text, Number, Yes/No, List, Colour), choices, default, help | Inspector group *Custom*; the app passes them to the component (`<TextBox countryCode="+91" />`) |
| **Events** | New events the component raises: name (`onLongPress`) and wording ("long pressed") | Designer Events tab: "When txtMobileNo is long pressed" → action; the app wires them (`onLongPress={…}`) |
| **Code** | The component's React Native code in the app (e.g. `components/TextBox.jsx`), starting from the standard code | The APK (generated app). The designer canvas and Preview keep showing the standard component |

An added property or event does something in the app when the component's code uses it: `props.countryCode`,
`props.onLongPress?.({ value })`. The Code tab lists the names that are available.

Hidden properties keep any value already saved in a screen. Changed list choices apply to saved values too: a screen
with a value that is no longer a choice shows it when saved or exported.

## How a change reaches a project

1. **Save as draft**: a published component never changes; saving makes a new draft version (e.g. `TextBox_v2`), or
   updates the draft that is already there.
2. **Publish** the draft (Component Library list).
3. Publish a **library version** (Component Library Versions, top of the page).
4. The Project Manager chooses that version for the project (Project › Component Library).

A project uses, for each component, the version in its library version, also for components already placed from an
earlier version. Without a library version: the component as it was placed.

## Checks

| When | Check |
|---|---|
| Typing in the editor | Same rules as the server: names, clashes with existing properties / events, required properties not hidden, choices, defaults that fit their type |
| Saving | The rules again; the code must compile (JavaScript with JSX) and must not contain anything that looks like a secret |
| Generating / building | The edited code replaces the standard file; it is scanned for secrets like every generated file; the build checks the app bundles before it goes to Expo. Two different edited codes for the same component file in one project stop the generation |

`mobilecode.manifest.json` of a generated app lists the components with edited code (`editedComponents`).

Note: a few component types share one code file (Cascading Dropdown uses `Dropdown.jsx`), so editing that file changes
both.

## Files

- Rules (Studio, server, design check, generator): `generator/app-template/shared/componentCustomization.js`
- Server: `backend/src/features/components/componentCustomizationService.js`
  (`GET /api/components/:id/editor`, `PUT /api/components/:id/customization`, `GET /api/components/projects/:projectId/customizations`)
- Studio: `studio/src/features/components/ComponentEditorPage.jsx`; the designer reads the project's customizations
  (`setProjectCustomizations` in `model/catalogModel.js`)
- Database: kept in `MobileCode_MasterComponent.DefinitionJson` (`customization`); `MobileCode_Component_List_sp` and
  `MobileCode_ComponentRelease_Items_sp` return `RootComponentID` (sql/02)
