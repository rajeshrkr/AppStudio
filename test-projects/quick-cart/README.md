# Quick Cart Demo — app variables (Increment 81)

A cart kept in the app: tap menu items, and the app works out the item count and the amount itself. No stored procedure runs until the order is placed, and no business database is needed for the demo (the menu is a screen variable).

![All screens](screenshots/quick-cart-all-screens.png)

## App variables (Project > App Settings > App variables)

| Name | Type | Starting value | Used for |
|---|---|---|---|
| `cart` | array | `[]` | the items in the cart: the menu row plus `Qty` |
| `cartCount` | number | `0` | number of items (sum of Qty) |
| `cartTotal` | number | `0` | amount (sum of Qty × Price) |

![App variables in App Settings](screenshots/app-settings-app-variables.png)

They are shared by both screens while the app is open, and kept in memory only: closing the app or a Clear session step (sign out) starts them again from the starting values.

## Screens

| # | Screen | Route | What it does |
|---|---|---|---|
| 1 | Quick Cart Shop | `shop` | Menu list ("Rows from formula" = `vars.menu`, a screen variable). Tap an item to add it. The bottom button shows `View cart \| 3 items \| ₹215`. |
| 2 | Quick Cart Basket | `basket` | Cart list ("Rows from formula" = `app.cart`). Tap an item to take one off. Bill: item total, delivery fee 30, taxes 5 %, to pay. **Place order**, **Clear cart**. |

### Actions

**Add to cart** (Shop, Card List *On item press*):

| Step | Set variable | Value (formula) |
|---|---|---|
| 1 | `app.cart` | `addOrIncrease(app.cart, event.row, 'ItemID', 'Qty')` |
| 2 | `app.cartCount` | `sum(app.cart, 'Qty')` |
| 3 | `app.cartTotal` | `sumProduct(app.cart, 'Qty', 'Price')` |
| 4 | Show message | `'Added ' + event.row.ItemName + ' (' + findItem(app.cart, event.row.ItemID, 'ItemID').Qty + ' in cart)'` |

**Take one off** (Basket): `app.cart = decreaseOrRemove(app.cart, event.row.ItemID, 'ItemID', 'Qty')`, then the same two steps for the count and amount.

**Clear cart:** Confirm, `app.cart = emptyList()`, count and amount again.

**Place order:** Condition `app.cartCount > 0` → message with the total → the three app variables back to empty → Navigate to Shop (Reset). In a real app, a Call & check step sends the cart to a stored procedure here (for example as JSON text: `text(app.cart)`).

### Formulas in properties

Text and Button texts use **fx** (formula) values, for example:

- Cart bar: `app.cartCount = 0 ? 'Tap an item to add it' : 'View cart  |  ' + app.cartCount + (app.cartCount = 1 ? ' item' : ' items') + '  |  ₹' + app.cartTotal`
- To pay: `'To pay: ₹' + (app.cartTotal + 30 + round(app.cartTotal * 0.05))`

![Rows from formula in the designer](screenshots/designer-rows-from-formula.png)

## Files

| File | Purpose |
|---|---|
| `quickCartDesigns.js` | The two screen designs and the app variables (source for everything below). |
| `sql/QuickCart_StudioProject.sql` | **Studio database:** project, App Theme (Sunset Orange), app variables, PM / Developer, component library version, 2 screens and their designs. One transaction. |
| `build-studio-sql.js` | Regenerates the SQL script and `designs/`. |
| `setup-quick-cart.js` | Creates the same project in a running Studio through its REST API. |
| `designs/*.json` | The designs, App Theme and app variables as readable JSON. |
| `screenshots/` | The test run in Studio Preview. |

## Run it

1. **Studio database:** the component library version must have Text, List / Card List, Container and Button (the default library has them). No component seed change is needed for this increment.
2. Open `sql/QuickCart_StudioProject.sql`, set the user names at the top (`admin`, `pm`, `developer`) and run it on the Studio database.
   Or, instead: `node test-projects/quick-cart/setup-quick-cart.js` against a running Studio.
3. Open **Projects → Quick Cart Demo → Preview** (start: Quick Cart Shop). No SQL connection or password is needed.

## Test cases

| # | Case | Expected |
|---|---|---|
| 1 | Open Shop | Bottom button: "Tap an item to add it" |
| 2 | Tap Masala Dosa twice, then Filter Coffee | Messages "Added Masala Dosa (1 in cart)", "(2 in cart)", "Added Filter Coffee (1 in cart)"; button "View cart \| 3 items \| ₹215" |
| 3 | Tap View cart with an empty cart | "Your cart is empty. Tap an item to add it." |
| 4 | View cart | "3 items in your cart"; Masala Dosa 2, Filter Coffee 1; item total ₹215, fee ₹30, taxes ₹11, to pay ₹256 |
| 5 | Tap Masala Dosa in the cart | "2 items in your cart", to pay ₹161 |
| 6 | Back to Shop | The button shows the new count and amount (shared app variables) |
| 7 | Clear cart → Clear | Empty list "Your cart is empty.", to pay "Your cart is empty", the Clear cart button is hidden (Visible = `app.cartCount > 0`) |
| 8 | Place order | "Order placed … ₹…"; Shop again (no Back), button "Tap an item to add it" |

Automated: `generator/tests/increment81AppVariables.test.js` (9 tests: list functions, app variable rules, design checks, generation, the add / take-off flow through the action steps).

## Known limits

- App variables live while the app is open; they are not saved on the phone (by design, for ERP data).
- The designer canvas shows sample rows for a list with "Rows from formula"; Preview and the app show the real list.
- A list holds at most 1000 rows; formulas are at most 500 characters.
