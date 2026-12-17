# QuickBite Food Order Demo — test project

A food ordering app built with the Studio, in an orange theme. The customer signs in with a mobile number and OTP, picks a restaurant, adds items, places the order, watches it on a map until it is delivered, and rates it. All business data comes from one SQL script with sample (mock) data. A JavaScript mock with the same rules is used by the tests and the demo server.

QuickBite and the restaurants are made-up names.

![All screens](screenshots/food-order-all-screens.png)

## Screens

| # | Screen | Route | What it does |
|---|---|---|---|
| 1 | Sign In | `login` | Mobile number → **Get OTP**. No title bar, orange wave at the top. |
| 2 | Verify OTP | `otp` | 4-digit OTP boxes (verifies by itself when the 4th digit is typed), **Verify and continue**, **Resend OTP**. Demo: the OTP is shown on the screen because no SMS is sent. |
| 3 | Restaurants | `home` | Greeting, delivery address, search (restaurant, cuisine or dish), the active order banner (tap to track), the restaurant list with rating, time, cost for two and offers. Sign out icon. |
| 4 | Menu | `menu` | Restaurant card (rating, time, offer), menu items (price, Veg / Non-veg, Bestseller, sold out). Tap an item to add it. **View cart** bar at the bottom with the item count and total. |
| 5 | Cart | `cart` | Items (tap one to remove one), bill (item total, delivery fee, taxes, to pay), delivery address, rider instructions, payment (Cash on delivery / UPI demo), **Place order – ₹total**. |
| 6 | Track Order | `track` | Status badge and message, the **Tracking Map** (route from the restaurant to home, rider moving, "Arriving in N min"), the order status timeline, order details. Refreshes every 5 seconds. **Rate your order** after delivery. |
| 7 | Rate Order | `rate` | Food and delivery stars, remarks, **Submit rating**. |

### Order status (demo speed)

The status is worked out from the time the order was placed, so nothing runs in the background:

| Seconds after placing | Status | Map |
|---|---|---|
| 0–20 | Order placed | route shown, no rider |
| 20–40 | Order accepted | |
| 40–60 | Preparing your food | |
| 60–100 | On the way | rider moves from the restaurant to home |
| 100+ | Delivered | rider at home, Rate your order |

Change the speed with the `DemoStageSeconds` setting (`MobileCodeSample_FD_Setting`); each stage lasts that many seconds and the ride lasts two stages. The "Arriving in N min" text uses the restaurant's delivery time.

## Pictures

Every restaurant has a **cover picture** and every menu item a **picture** (column `ImageKey`). The procedures return `ImageUrl`, bound to the Card List image (Restaurants, Menu, Cart) and to the cover **Image** at the top of the Menu screen.

| Setting `ImageBaseUrl` | `ImageUrl` |
|---|---|
| empty (demo default) | a data URL of the picture stored in `MobileCodeSample_FD_Image` (`sql/FoodOrder_Images.sql`); no image server needed |
| `https://your-host/food-images/` | that URL + `ImageKey` + `.jpg`, e.g. `https://your-host/food-images/masala-dosa.jpg` |

The demo pictures are drawn illustrations (not photos), 300 x 200 for items and 600 x 267 for covers, at most 16 KB each: `images/*.jpg`. To use real photos, copy your photos with the same names to an HTTPS folder and set the setting:

```sql
UPDATE MobileCodeSample_FD_Setting SET SettingValue = N'https://your-host/food-images/' WHERE SettingKey = N'ImageBaseUrl';
```

or replace the rows of `MobileCodeSample_FD_Image` (JPEG / PNG, base64). For a new item, set its `ImageKey`.

## Rules (checked by the procedures)

- Mobile: 10 digits starting 6–9 (`+91`, spaces and `-` are removed). At most 5 OTPs in 10 minutes.
- OTP: valid 5 minutes (`OtpMinutes`), 3 wrong tries, works once. A new number becomes a new customer ("Guest").
- Cart: one restaurant at a time (adding from another restaurant clears the cart, with a message), at most 10 of an item, no closed restaurants or sold-out items.
- Bill: delivery fee 30 (free for restaurants with "Free delivery"), taxes 5% (`DeliveryFee`, `TaxPercent`).
- Place order: cart not empty, restaurant open, address at least 10 characters, payment COD or UPI. The address is kept for next time.
- Rating: only after delivery, once, 1–5 stars for food and for delivery.

## Files

| File | Purpose |
|---|---|
| `sql/FoodOrder.sql` | **Business database:** 10 tables, sample data (6 restaurants, 26 menu items, a sample customer and a past order), 14 stored procedures. Re-runnable. |
| `sql/FoodOrder_Images.sql` | **Business database:** the 32 pictures (6 covers, 26 items). Run after `FoodOrder.sql`; re-runnable. |
| `images/*.jpg` | The same pictures as files (for an image server). |
| `sql/FoodOrder_StudioProject.sql` | **Studio database:** project, PM / Developer, App Theme (Sunset Orange), SQL connection, 14 allowed procedures, 7 screens and their designs. One transaction. |
| `designs/*.design.json` | The 7 screen designs as readable JSON. |
| `foodOrderDesigns.js` | Source of the designs; `build-studio-sql.js` regenerates the Studio script and `designs/`. |
| `setup-food-order.js` | Creates the same project in a running Studio through its REST API. |
| `mock/foodOrderMock.js` | The procedures in JavaScript (same rules, columns and messages). |
| `screenshots/` | The test run in Studio Preview. |

### Stored procedures (schema dbo)

| Procedure | Parameters | Used on |
|---|---|---|
| `MobileCodeSample_FD_Otp_Send_sp` | Mobile | Sign In, Resend OTP |
| `MobileCodeSample_FD_Otp_Verify_sp` | Mobile, Otp | Verify OTP |
| `MobileCodeSample_FD_Home_Get_sp` | CustomerID | Restaurants (greeting, address, active order) |
| `MobileCodeSample_FD_Restaurant_List_sp` | Search | Restaurants |
| `MobileCodeSample_FD_Restaurant_Get_sp` | RestaurantID, CustomerID | Menu (restaurant card, cart bar) |
| `MobileCodeSample_FD_Menu_List_sp` | RestaurantID, CustomerID | Menu |
| `MobileCodeSample_FD_Cart_Add_sp` | CustomerID, ItemID | Menu (tap an item) |
| `MobileCodeSample_FD_Cart_Remove_sp` | CustomerID, ItemID | Cart (tap an item) |
| `MobileCodeSample_FD_Cart_Get_sp` | CustomerID | Cart items |
| `MobileCodeSample_FD_Cart_Summary_sp` | CustomerID | Cart bill, address |
| `MobileCodeSample_FD_Order_Place_sp` | CustomerID, Address, PaymentMode, Instructions | Place order |
| `MobileCodeSample_FD_Order_Track_sp` | OrderID, CustomerID | Track Order (status, map) |
| `MobileCodeSample_FD_Order_Steps_sp` | OrderID | Track Order (timeline) |
| `MobileCodeSample_FD_Order_Rate_sp` | OrderID, CustomerID, FoodRating, DeliveryRating, Remarks | Rate Order |

MsgCode 0 = success, 1 = business rule; MsgDesc is shown to the user as is. Parameters are NVARCHAR / INT only.

## Run it

1. **Business database** (isolated development database, SQL Server 2016 SP1 or later): run `sql/FoodOrder.sql`, then `sql/FoodOrder_Images.sql`.
2. **Studio database:** run `sql/03_MobileCode_Base_ComponentSeed.sql` (it includes **Tracking Map**), then in Admin > Component Library add Tracking Map to a library version and publish it. The version must also have Image, OTP / Secret Code, List / Card List, Status Badge, Workflow / Timeline, Rating, Collapsible Section and Search Box.
3. **Studio database:** open `sql/FoodOrder_StudioProject.sql`, set the values at the top (project name, user names, business server / database / login) and run it.
4. **SQL password:** set `@CopyPasswordFromConnectionID`, or open **Projects → QuickBite Food Order Demo → App Settings → SQL connections**, type the password and Save.
5. **Preview:** start at Sign In and use any 10-digit number, e.g. `9876543210` (sample customer Priya, with an address).

Or, instead of steps 3–4: `node test-projects/food-order/setup-food-order.js`.

## Test cases

| # | Case | Expected |
|---|---|---|
| 1 | Get OTP with `12345` | "Enter a valid 10-digit mobile number." |
| 2 | Wrong OTP | "Incorrect OTP. 2 attempt(s) left." |
| 3 | Right OTP | Restaurants screen, "Welcome, Priya!" |
| 4 | Search "pizza" | Only Pizza Piazza |
| 5 | Open Wok This Way, tap an item | "This restaurant is closed now. Try another one." |
| 6 | Pizza Piazza → Pasta Alfredo | "Pasta Alfredo is sold out." |
| 7 | Add from one restaurant, then another | The cart starts again, with a message |
| 8 | Tap an item in the cart | One is removed, the bill updates |
| 9 | Place order with a short address | "Enter the full delivery address." |
| 10 | Place order | Track Order (no Back), status moves on every 20 s, the rider moves on the map |
| 11 | Back to restaurants while on the way | Banner "Your order from … is on the way. Tap to track." |
| 12 | After delivery | Rate your order → stars → "Thank you for rating your order!" → Restaurants, banner gone |

Automated: `generator/tests/foodOrderDemo.test.js` (8 tests: OTP, cart and order rules, tracking over time, rating, the Tracking Map component, designs, generation).

## Re-checked on the V9 base (2026-11-03)

The whole flow was run again in Studio Preview on the 2026-11-02 base (sign in with OTP, restaurants, menu, cart, place order, on the way, delivered, rate banner); the screenshots are from that run. Small changes: the demo OTP hint is one box (the icon used to sit outside it), and order statuses (Order placed, Preparing, On the way) get the blue status colour instead of grey.

## Known limits
- **Map:** the Tracking Map is a drawn street map (no Google Maps, no API key). The streets, the four route shapes and the rider position are illustrations, not real places.
- **OTP:** no SMS gateway; the demo shows the OTP on the screen and in the message. For a real app, send the code by SMS in `Otp_Send_sp` and remove `DemoOtp`.
- **Preview on a real SQL Server:** the SQL test runner rolls back changes, so the cart and orders are not kept between steps. Use the generated app or the demo mock for the full flow.
- **Payment:** UPI is a label only; no payment gateway.
