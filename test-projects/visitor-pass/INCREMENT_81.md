# Increment 81 — Navigation and link expiry foundation

Run `sql/01_VisitorPass_Demo.sql` then `sql/02_Navigation_And_LinkExpiry.sql` in a disposable SQL Server 2016+ database.

- One common factory map; Security assigns entry gate and destination; route master provides coordinate path.
- Navigation token becomes active on Gate In, is revoked at employee ACCEPT, and also expires at Gate Out or after 8 hours.
- Feedback token becomes active at Gate Out, expires after first successful submission or after 7 days.
- All new SQL objects use MobileCode_ prefix; procedures use _sp suffix.
- Mock gates, locations, and routes included. The sample image path is a placeholder, not an actual factory map.
- Browser and Studio integration are not complete; see browser/README.md for API contract.
