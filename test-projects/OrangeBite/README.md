# OrangeBite FoodApp — Studio import with 32 embedded images

Adapted from the **QuickBite Food Order Demo already present in the uploaded RNLCS V9 base**. This package retains its tested screen design JSON, stored-procedure contracts and image bindings, and changes the Studio project/app branding to **OrangeBite**. Internal SQL object names remain `MobileCodeSample_FD_*` intentionally to preserve their existing references.

## Contents

- `sql/01_OrangeBite_Mock_Database.sql`: mock business tables, sample data and 14 procedures.
- `sql/02_OrangeBite_Images.sql`: embeds 32 JPEG illustrations as SQL image records (no public image hosting required).
- `sql/03_OrangeBite_Studio_Project.sql`: creates a **new** OrangeBite Studio project, theme, connection, allowed procedures, 7 editable screens and action workflows.
- `images/`: the same 32 JPEG files for reference or optional external hosting.
- `designs/`: 7 editable Studio screen design JSON files and app theme.

## Run order

1. Create/use an **isolated development business database** (do not run mock setup on production). Execute `01_OrangeBite_Mock_Database.sql` there.
2. Execute `02_OrangeBite_Images.sql` in that **same business database**.
3. In `03_OrangeBite_Studio_Project.sql`, update the configuration variables near the top: Admin, PM and Developer usernames; business SQL server/database/login; optionally a published component `@ReleaseID`. Run it in the **Studio database**, e.g. `MOBDB_SIM`.
4. In Studio Project → App Settings → SQL connections, provide the actual database password. The script cannot create a valid encrypted password without reusing an existing encrypted connection.
5. If testing SPs in Studio Preview, enable **only the chosen development database** in `MobileCode_AllowedTestDatabase` in the Studio DB, subject to your organization's test-runner policy.
6. Open OrangeBite → Screens → Sign In → Preview. Use a test mobile number (e.g. `9876543210`). The OTP demo displays the generated OTP; no SMS service is needed.

## Seven screens

Sign In → Verify OTP → Restaurants → Menu → Cart → Track Order → Rate Order.

## Image behavior

The business SPs return `ImageUrl` for restaurant covers and food items. By default `ImageBaseUrl` is empty and the SP returns a data URL from the image records inserted by `02_OrangeBite_Images.sql`. The CardList and Image component bindings are already defined in the screen JSON. This does **not** require Figma or AI.

## Important compatibility notes

- The Studio SQL automatically selects a **published component release** containing all required components, including `CardList`, `Image`, `OTPInput`, `TrackingMap`, etc. If your release is missing one, publish it before importing; the SQL will report the missing component.
- This creates a **new project** and does not overwrite existing ProjectID 11. If `OrangeBite FoodApp` already exists, change `@ProjectName` (for example `OrangeBite FoodApp Images Demo`) rather than deleting existing data.
- The source demo uses `MobileCodeSample_FD_*` mock object names, not `MobileCode_Mock_OrangeBite_*`. The Studio SQL references those same objects consistently. Do not mix this mock database with an older OrangeBite mock SP script.
- SQL scripts are provided as source artifacts and have not been executed against your live SQL Server.
