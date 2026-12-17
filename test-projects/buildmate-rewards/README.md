# BuildMate Rewards: coupon scan, points and cash wallet (Generic API sample)

A loyalty app for masons and contractors, built only from Studio components and hand-coded stored procedures.
Every bag has a coupon (QR code). Scanning it credits **points** (spent on rewards) and **cash** (claimed to the
bank). The app runs in **Generic API** mode: the company API runs the procedures.

| Screen | What it shows |
|---|---|
| Sign In | Mobile number; a new member also gives a name. Demo member **9876543210 (Parthipan)**. |
| Home | Hello and name, bell with unread count, Total Points of the financial year, ₹ ready to claim (Redeem Now), Quick Action tiles, Call / WhatsApp the engineer (Open link step), bottom menu (Home, Scan, Rewards, Profile). |
| Scan Coupon | QR scanner (camera) or a typed code; the result card shows the product, points and ₹. |
| Payment Dashboard | Paid this year, Scanned (ready to claim) with **Claim**, Processing (tap to refresh); "yearly limit, update PAN" note and "update Aadhaar" link when they apply. |
| Wallet History | Scans by day (credits) and claims (Processing / Paid / Rejected). |
| Purchased Products | Bags per product, points and ₹ earned, last scan. |
| Rewards | Catalogue with points and stock; tap to add to the cart. |
| Cart | Total, points available, remove items, **Place order**, recent orders. |
| Notifications | Credits, claims, payments, orders, KYC; mark all as read. |
| Profile | Member details, PAN and Aadhaar (masked) with their status and forms, engineer, sign out. |

Screenshots (Studio Preview): `screenshots/`.

## Rules (all in the stored procedures)

- **A coupon is credited once.** The `UPDATE ... WHERE ScannedBy IS NULL` only succeeds for an unscanned coupon, so two
  phones scanning the same code at the same moment cannot both get it. Expired and blocked coupons are refused; at most
  100 scans a day per member (`MobileCodeSample_BM_Config`). A QR code may hold a link (`https://.../c/BMA900001`) or
  just the code; case and spaces do not matter.
- **Claims**: at least ₹100; Aadhaar must be given first. Without a **verified PAN** a member can claim at most
  ₹20,000 in a financial year (April-March). The claim is cut to what is left of the limit ("The rest needs a verified
  PAN"), or refused when nothing is left. One claim at a time per member (row lock).
- **Rewards**: enough points and stock, at most 5 of one reward; the order takes the points and the stock together.
- **KYC**: PAN format checked (ABCDE1234F) and kept for tax; Aadhaar: only the **last 4 digits** are kept. Both are
  "Being verified" until the back office (or a KYC service on the API server, e.g. Cashfree) verifies them.
- Back office procedures (not on the app's list): `MobileCodeSample_BM_Claim_Settle_sp` (pay / reject a claim with the
  bank reference) and `MobileCodeSample_BM_Kyc_Verify_sp`.

Every app procedure takes `@UserID` and `@DeviceID`. The Studio server fills them from the app session opened after
`Member_SignIn_sp` (Project › Execution Mode › App sign-in, user ID column `UserID`); the app never sends them, so a
member cannot see another member's wallet.

## Demo data

- Parthipan this year: 2,600 bags scanned (18,600 points, ₹48,000), ₹19,990 already paid (two claims), one reward
  delivered. So: **Total points 18,600**, **ready ₹28,010**, **paid ₹19,990**, and the yearly limit is reached; no PAN
  or Aadhaar yet.
- Coupons to scan: `BMA900001` ... `BMA900050`, and the same for BMB, BMC, BMD. `BMA990001` is expired, `BMB990001`
  is blocked.
- Walk-through: Redeem Now → Claim ("Update your Aadhaar") → Profile: Aadhaar `234567890123`, PAN `ABCDE1234F` → Claim
  ("PAN is being verified") → back office verifies the PAN → Claim sends ₹28,010.

## Install

1. Business test database (SQL Server 2017 or later, `STRING_AGG`): run `sql/BuildMateRewards.sql` (re-runnable).
   Remove with `sql/BuildMateRewards_Remove.sql`.
2. The Generic API: your company API runs these procedures with the parameters the Studio sends
   (`POST { "procedureName": "dbo.X", "parameters": { ... } }`, reply `{ "resultSets": [ { "rows": [...] } ] }`).
   To try it without your API: `PORT=8090 API_KEY=change-me node test-projects/buildmate-rewards/api/server.js`
   (in-memory data, same rules), behind HTTPS.
3. Create the project, either way:
   - **In the Studio database** (no running Studio needed): set the variables at the top of
     `sql/BuildMateRewards_StudioProject.sql` (project name, users, SQL connection, `@GenericApiUrlDev`) and run it as a
     DBA. Then type the SQL connection password in Projects › BuildMate Rewards › App Settings › SQL connections (or set
     `@CopyPasswordFromConnectionID`), and, if your API needs a key, add it in Project › Execution Mode (secrets are
     encrypted by the Studio, so the script cannot write them).
   - **Through a running Studio:**
     `GENERIC_API_URL=https://your-host/generic GENERIC_API_KEY=change-me DEMO_SQL_SERVER=... DEMO_SQL_DATABASE=... DEMO_SQL_USER=... DEMO_SQL_PASSWORD=... node test-projects/buildmate-rewards/setup-buildmate-rewards.js`
   Both create the project, camera permission, theme, the allowed list (19 procedures), Generic API mode, App sign-in
   and the 10 screens with their designs.
4. Open the project › **Preview** (Development) and sign in with 9876543210. In Preview the scanner has a "Simulate
   scan" box (no camera in the browser).

## Files

| File | Purpose |
|---|---|
| `buildMateDesigns.js` | The 10 screen designs, App Theme (navy and gold), app variable, App sign-in, camera permission. |
| `sql/BuildMateRewards.sql` | Tables, demo data and the procedures (19 for the app, 4 internal / back office). |
| `mock/buildMateMock.js` | The same rules in memory (tests, reference API). |
| `api/server.js` | Reference Generic API on the mock (no dependencies). |
| `setup-buildmate-rewards.js` | Creates the project through the Studio API (Generic API mode). |
| `sql/BuildMateRewards_StudioProject.sql` | Creates the same project directly in the Studio database (one transaction). |
| `build-studio-sql.js`, `designs/*.json` | Regenerates that script and the readable designs from `buildMateDesigns.js`. |

## What the sample does not do yet

- **Language switch**, **push notifications**: not in the Studio yet (the bell is an in-app list from the procedures).
- **Payout**: the claim is paid by your team (bank / UPI) and recorded with `Claim_Settle_sp`; no payment gateway.
- **KYC verification**: format checks only; real verification (Aadhaar OTP, PAN) runs on the API server.

## Tested

- `generator/tests/buildMateDemo.test.js` (10 tests): the rules on the mock (credit once, expired / blocked / unknown,
  daily limit, Aadhaar then PAN, limit cut, rewards, notifications), every design valid, the whole app generated and
  parsed, the scanner wired (value and onScan).
- Studio Preview walk-through on the mock (screenshots), no page errors.
- The reference API answers the Generic API contract and refuses procedures that are not on its list.
- **Not run here:** `BuildMateRewards.sql` on a real SQL Server and the setup script against a live Studio. The mock
  implements the same rules; run the script on your test database and walk through once before showing it.
