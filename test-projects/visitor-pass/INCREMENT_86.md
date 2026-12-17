# Increment 86 — Security route preview

Adds a **staff-only live route preview** before Security assigns the destination. The route is loaded from the existing SQL route master, not from hard-coded employee-specific maps. Invalid gate/building combinations return a visible error. The navigation and feedback visitor pages remain browser-only, and the existing SQL expiry conditions are unchanged.

## Installation

1. Retain and configure the Increment 85 Studio and Visitor Pass demo.
2. Run `sql/04_RoutePreview.sql` in the Visitor Pass demo database after scripts 01–03.
3. In `functional-demo`, install dependencies (`npm install`) and start (`npm start`).
4. Sign in as `security1`, register a visitor, select gate/building, click **Preview Route**, then **Assign Route** and **Gate In**.

This increment does not implement Studio-native dynamic dropdown or full React Native screen wiring. The preview enhancement is in the standalone staff demo. SQL Server integration and browser end-to-end execution have not been tested in this environment.
