# Increment 87 - Studio screen integration

Adds native Studio screen components for visitor security registration: employee, gate and building Dropdowns, shared IndoorNavigationMap preview, and BarcodeGenerate QR preview. Existing Security, Employee and Gate Out workflows remain generated as Studio project screens with stored procedure actions.

## Generate Studio project SQL
`node test-projects/visitor-pass/build-studio-sql.js`

Run the visitor business SQL scripts 01, 02, 03 and 04 in order, then execute `test-projects/visitor-pass/sql/VisitorPass_StudioProject.sql` in the Studio database. Configure the SQL connection password and publish a component library containing Text, TextBox, Button, Dropdown, IndoorNavigationMap and BarcodeGenerate.

## Limitations
The dropdowns have static demo options pending runtime dataset binding. The QR and route preview use placeholder/demo values until linked to procedure outputs. The Studio SQL generator is validated syntactically, but no SQL Server or running Studio was available for end-to-end tests. Photo capture and SMS/WhatsApp delivery are not yet Studio-wired. Do not deploy this mock-data demo to production.
