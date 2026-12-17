# CineQuick — movie ticket booking sample (Increment 88)

A complete sample app built only from Studio components and hand-coded stored procedures, with the new
**Seat Map** component for choosing seats.

**Flow:** Sign in (mobile) → Movies → Shows (date, show time) → **Select Seats (Seat Map)** → Booking Summary (bill, payment)
→ Ticket (entry QR, cancel) → My Bookings

| Screen | What it shows |
|---|---|
| Sign In | Mobile number, name for new customers. Demo customer **9876543210 (Priya)**. |
| Movies | Greeting, cinema, search, next booked show banner, now-showing list, My bookings. |
| Shows | Movie details and rating, date dropdown (7 days), show times with prices and seats left ("Filling fast"). |
| Select Seats | Seat Map: Recliner / Gold / Silver with prices, gangways after seats 4 and 10, sold and blocked seats, up to 6 seats, total. |
| Booking Summary | Seats by class, tickets, convenience fee, GST, amount payable, hold timer, UPI / Card / Pay at counter. |
| Ticket | Status, show, seats, booking ID, entry QR; Cancel booking up to 2 hours before the show. |
| My Bookings | Upcoming (soonest first), watched and cancelled bookings. |

## Who is signed in: @UserID and @DeviceID (Increment 90)

- **Login:** the Sign In screen calls `Customer_SignIn_sp`. When it answers MsgCode 0, the **Studio server** opens an
  app session for its `UserID` column (the mobile number) and the phone's device ID (Project › Execution Mode ›
  App sign-in; the setup scripts set it).
- **Every other procedure** has `@UserID` and `@DeviceID` parameters, and the server fills them from that session.
  The screens never send them, and values the app tries to send are ignored. A customer cannot open another
  customer's bookings.
- **Ending a session:** sessions last 8 hours. Admin / Project Manager can sign out a user or block a device in
  **App Sessions**; the app then returns to Sign In with the reason.
- **Preview:** works the same way, using the user from the Preview login and device `PREVIEW-<Studio user>`.

## Booking rules (in the stored procedures)

- 1 to 6 seats per booking. Wheelchair spaces (E1, E14) cannot be booked.
- Seats are **held for 7 minutes** after Proceed. Others see them as sold; a new choice replaces your earlier hold.
- If someone else takes a seat between selecting and Proceed, the app says *"Seat G3 was just booked by someone
  else. Pick another seat."* and reloads the map. A filtered unique index (`UX_MobileCodeSample_CQ_BookingSeat_Active`)
  makes double booking impossible even when two people press Proceed at the same moment.
- Booking closes 10 minutes before the show. Cancellation closes 2 hours before; the ticket amount is refunded,
  the convenience fee is not (demo).
- Payment is a demo: confirming always succeeds. A real app calls the payment gateway before `Booking_Confirm_sp`.
- Shows are kept 7 days ahead automatically (`Show_Dates_sp` calls `MobileCodeSample_CQ_Demo_Refresh_sp`), with
  box-office sales so every seat map has sold seats.

## Seat Map component (new in the library)

| Property | Meaning |
|---|---|
| Seats | Filled by a data source: one row per seat. Columns (names are properties): `SeatCode`, `RowLabel`, `SeatNo`, `Status` (Available / Booked / Blocked), `SeatClass`, `Price`. |
| Aisle after seat numbers | e.g. `4,10` adds gangways. Missing seat numbers leave empty places, so short rows line up. |
| Max seats per booking | 1–20 (CineQuick: 6). |
| Screen text, currency, legend, summary | Optional display settings. |

- **Order:** classes and rows appear in the order the procedure returns them (CineQuick: back row J first; the screen is drawn at the bottom).
- **Value:** the selected seat codes as text, e.g. `F7,F8`. Map it straight to a procedure parameter (here `@SeatCodes` of `Booking_Hold_sp`). Required and Max seats are checked by the Validate step.
- **Fit:** seats size themselves to the phone width (15–32 px) and scroll sideways only on very narrow screens.
- **Feedback:** tapping a sold seat says so.

It works in the Screen Designer (a sample layout until data arrives), Preview and the Expo app. Run
`sql/03_MobileCode_Base_ComponentSeed.sql` once: it adds Seat Map and publishes a new library version with it;
move the project to that version in Project › Component library.

## Install

Studio database (once, for the component):

1. `sql/03_MobileCode_Base_ComponentSeed.sql`

Business test database (where the project's SQL connection points; SQL Server 2017 or later — `STRING_AGG`):

2. `test-projects/cine-quick/sql/CineQuick.sql` (re-runnable). Remove with `CineQuick_Remove.sql`.

Then create the project, either way:

- **From a running Studio:**
  `DEMO_SQL_SERVER=... DEMO_SQL_DATABASE=... DEMO_SQL_USER=... DEMO_SQL_PASSWORD=... node test-projects/cine-quick/setup-cine-quick.js`
  It works through the Studio's REST API as Admin, Project Manager and Developer.
- **Or in the Studio database:** run `sql/CineQuick_StudioProject.sql` (set the variables at the top), then type
  the SQL connection password in Projects › CineQuick › App Settings.

`node test-projects/cine-quick/build-studio-sql.js` regenerates `CineQuick_StudioProject.sql` and `designs/*.json`
from `cineQuickDesigns.js`.

**Procedures for the allowed list (14):** `MobileCodeSample_CQ_Customer_SignIn_sp`, `_Home_Get_sp`, `_Movie_List_sp`,
`_Movie_Get_sp`, `_Show_Dates_sp`, `_Show_List_sp`, `_Show_Get_sp`, `_Show_Seats_sp`, `_Booking_Hold_sp`,
`_Booking_Summary_sp`, `_Booking_Confirm_sp`, `_Booking_Get_sp`, `_Booking_Cancel_sp`, `_Booking_List_sp`.
Internal (not on the list): `_Demo_Refresh_sp`, `_Hold_Expire_sp`.

## Files

| File | Purpose |
|---|---|
| `cineQuickDesigns.js` | The 7 screen designs, App Theme (CineQuick red) and app variables (`customerId`, `customerName`). |
| `sql/CineQuick.sql` | Tables, sample data (4 movies, 2 screens × 122 seats, 8 shows a day) and the procedures. |
| `mock/cineQuickMock.js` | The same rules in memory, for running without SQL Server (tests, demo). |
| `setup-cine-quick.js`, `build-studio-sql.js` | Create the project through the API or as a Studio-database script. |
| `screenshots/` | Studio Preview, including a seat taken by someone else meanwhile, and the Screen Designer. |

## Tested

- `generator/tests/cineQuickDemo.test.js` (9 tests): booking rules on the mock, every design and the theme valid,
  the whole app generated.
- `generator/tests/seatMap.test.js` (8 tests): layout, selection rules, value, validation, size fitting, generated code.
- Studio Preview walk-through (screenshots).
- All 103 code files of the generated Expo app compile (esbuild).
- **Not run here:** `CineQuick.sql` on a real SQL Server (no SQL Server in this environment). The mock implements the
  same rules, but run the script on your test database and do one booking before showing it.
