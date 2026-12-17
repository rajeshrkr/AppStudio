# Component names in generated code

The generated app uses the **name** given to each component in the Studio (Inspector › Name), not the Studio's
internal id. What you see in the designer is what you find in the code:

```js
// screens/register.logic.js
export const NAMES = {
  btnSubmit: "btnSubmit", // Button (Studio id cmp_save0001)
  txtMobileNo: "txtMobileNo", // Text Box (Studio id cmp_mobile01)
};
export const store = createScreenStore(NAMES, () => ({
  components: {
    txtMobileNo: {"error":null,"value":""}, // Text Box
  },
}));
// 2. Show txtMobileNo.value in lblMessage
if ((await step(2, "SetProperty", {"component":"lblMessage", ...})) === FAILED) return false;
```

The screen UI reads components the same way (`c.txtMobileNo.value`, `testID="txtMobileNo"`). The Studio id is kept
only as a comment in `NAMES`, to find the component in the Studio. Studio designs, Preview and saved versions are
unchanged.

## Naming rules

| Rule | Example |
|---|---|
| Letters and digits only: no spaces, no special characters (`- _ . @ #` ...) | `txtMobileNo`, not `txt Mobile-No` |
| Starts with a small letter | `txtMobileNo`, not `TxtMobileNo` or `1stName` |
| At most 40 characters | |
| Unique on the screen | |
| Not a word the code already uses (`delete`, `new`, `class`, `constructor`, `event`, `app`, `vars`, ...) | `btnDelete`, not `delete` |

A type prefix keeps names readable: `txt` text box, `btn` button, `lbl` label / display, `ddl` dropdown, `chk` checkbox,
`dtp` date, `grd` grid, `cnt` container, `img` image, `map` map.

In the designer, the Name field drops spaces and special characters as you type and explains why; a name that breaks a
rule is not saved. New components get a valid name (`textBox1`), as do fields made with *Form / Details from stored
procedure* (from the column name). The same rule is checked again when a design is saved or the app is generated, so
an older design with a name that breaks it shows which component to rename.

Rules: `generator/app-template/shared/componentNameRules.js` (used by the Studio and the generator).
Renaming for the generated code: `generator/src/generator/componentNames.js`.
