# Design system for app screens

Three things in the Screen Designer help app screens look professional and consistent:
the design scales in the Style tab, screen templates, and the design check.

## 1. Design scales (Style tab)

| What | Steps |
|---|---|
| Margin / padding (dp) | 0 · 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 |
| Corner radius (dp) | 0 · 4 · 8 · 12 · 16 · 24 · Pill (999) |
| Border width (dp) | 0 · 1 · 2 · 4 |
| Font size (sp) | Caption 12 · Small 13 · Body 15 · Large 17 · Title 20 · Heading 2 24 · Heading 1 30 · Display 36 |

- These fields are now drop-downs that offer only the scale steps.
- A value from an older screen that is off the scale is still shown:
  - marked with `*` in the spacing box;
  - as "(off scale)" with a **Snap** button in the other fields.
- Nothing is changed automatically. Existing screens keep their values until you snap them or use the design check's Fix.
- Every colour field shows the **App Theme colours** as swatches: Primary, Secondary, Heading, Text, Muted, Border, Surface, Background, Success, Warning and Danger. Picking one keeps the screen on brand. The App Theme presets are set in the project settings.

## 2. Screen templates

Open them from **Components → Screen template…**, or from **Start from a template** on an empty screen.

| Template | Contents |
|---|---|
| Login | Brand icon, welcome text, mobile number + PIN in a card, Sign in, Forgot PIN? |
| Dashboard | Greeting, 4 KPI cards in two columns, recent activity list |
| List with search | Title, search box, card list with an empty-list message |
| Detail | Header card with status badge, read-only fields, Edit / Back |
| Form | Title, "required" hint, fields grouped in a card, one Save button |
| Step wizard | Details step → Review step → Submit |
| Profile | Avatar, name and role, contact details, notification switch, Sign out |
| Success / empty state | Large icon, message, primary + secondary action |

- Templates use the project's **published master components**. If a type is not published, the gallery says which one; ask the Admin to publish it.
- On a screen that already has components, a template is added **below** them. Tick *Replace* to swap them out instead.
- Applying a template is one undo step.
- The screen title is filled in only when the screen has none.
- Every template scores 90 or more in the design check.
- After applying one: change the texts, bind data (Data tab), and attach actions to the buttons.

## 3. Design check (right panel → "Design NN")

The tab shows a score out of 100 and a grade (Excellent ≥ 90, Good ≥ 75, Fair ≥ 50, Needs work below 50).
Each suggestion has **Select**, and the common ones have **Fix**. **Fix all** applies every fix as one undo step.

| Check | Severity | Fix |
|---|---|---|
| Screen has no title | warning | Title from the route name |
| Text colour contrast below 4.5:1 (3:1 for large text) | error | White or theme text colour, whichever reads better |
| Text smaller than 12 | warning | Set to 12 |
| Button / tappable icon shorter than 44 dp | warning | Height 44 |
| Spacing, radius, border or font size off the scale | warning | Snap to the nearest step |
| 3 or more Primary buttons | warning | Keep the first, make the others Secondary |
| Card List / Data Grid without an empty-list message | warning | "Nothing to show yet." |
| Button with neither text nor icon | error | - |
| More than 3 custom colours outside the App Theme | warning | - (use the swatches) |
| Image without Alt text | tip | Alt from the component name |
| Button text over 24 characters | tip | - |
| Containers nested more than 4 levels | tip | - |

- Penalties: error −12, warning −6, tip −2.
- The check is advisory: it never blocks Validate, Save or a build.

## Code

- `generator/app-template/shared/designSystem.js`: pure module with no imports.
  - Scales: `SPACING`, `RADIUS`, `BORDER`, `FONT_SIZES`.
  - Helpers: `snapTo`, `isOnScale`, `stepLabel`, `contrastRatio`.
  - Check and fixes: `designCheck(design, theme)`, `applyDesignFix`, `applyAllDesignFixes`.
- `studio/src/features/screenDesigner/model/screenTemplates.js`: `SCREEN_TEMPLATES`, `templateTypes`, `applyScreenTemplate`.
- UI:
  - `panels/ScreenTemplateDialog.jsx`;
  - `components/DesignCheckPanel.jsx`;
  - `properties/StyleEditor.jsx` (`ScaleField`, spacing box);
  - `properties/PropertyEditor.jsx` (`ColorField` swatches).
- Tests: `model/designSystem.test.js` and `model/screenTemplates.test.js`. Every template is checked to be a valid Design JSON that passes the design check.

No database or backend changes.
