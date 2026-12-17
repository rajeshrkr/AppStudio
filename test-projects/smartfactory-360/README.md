# SmartFactory 360 — RNLCS V9 Studio project

Theme: Industrial Teal (#0F766E), deep slate (#102A43), amber (#F59E0B), white. Suggested app font: Manrope (fallback system sans-serif). The project SQL configures primary color; font must be configured in the Project Manager app theme UI if supported. Studio corporate theme remains unchanged.

## Install
1. Use a separate **SmartFactoryDev** SQL Server test database. Run sql/01, 02, 03 in order.
2. In the Studio database, publish a component release with Text, TextBox and Button.
3. Run `node test-projects/smartfactory-360/build-studio-sql.js` from the rnlcs root (already generated JSON and project SQL included).
4. Edit SQL project script's Admin/PM/Developer users, SQL connection and encryption settings; execute it in the Studio database. Configure connection password in Studio.
5. Open SmartFactory 360 Demo in Studio, assign developer screens, and preview.

## Scope and limitations
20 Studio-native screens with gateway action bindings and 160 mock business records. Save and Load workflows use SQL stored procedures. This is a **foundation demo**, not a fully operational manufacturing app: role-specific permissions, cross-module workflows, advanced dashboards, QR, geofencing, notifications, charts, dynamic grids and fonts in runtime require further implementation. No standalone browser application is included. SQL Server and full Studio preview have not been tested.
