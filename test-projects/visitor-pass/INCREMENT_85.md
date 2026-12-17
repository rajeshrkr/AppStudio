# Increment 85 — Studio screen records and workflow definitions

This increment adds 3 Studio screen designs (Security Registration, Employee Meeting, Security Gate Out) and a generator for an importable Studio SQL project definition. Each screen has gateway stored-procedure bindings and button workflow actions.

## Installation
1. Run `sql/01_VisitorPass_Demo.sql`, `sql/02_Navigation_And_LinkExpiry.sql`, then `functional-demo/sql/03_DemoLinks.sql` in the **business demo database**.
2. Run `sql/VisitorPass_StudioProject.sql` in the **Studio database**, after reviewing the configuration variables at the top. Requires existing active Admin/PM/Developer users and a published library release with Text, TextBox, Button.
3. In Studio Project App Settings configure the SQL connection password and verify the allowed procedure mapping.
4. Open the three created screens in Designer/Preview.

## Limitations
These are initial Studio workflow screens, not a production-complete visitor application. IDs are currently entered as text rather than selected through bound dropdown lists; login, photo camera, generated QR rendering, dynamic list views, navigation map data binding, actual SMS/WhatsApp and browser hosting are not integrated into the Studio screens. Existing standalone demo remains for these capabilities. SQL was generated and JS syntax checked but not executed on SQL Server. Verify workflow input typing and stored-procedure authorization in the target environment before use.
