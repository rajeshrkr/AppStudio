# Increment 84 — Visitor Pass runnable demo enhancements

This distribution contains the full existing RNLCS V9 Studio source inherited from Increment 83 and the runnable SQL-backed visitor-pass demo.

Changes in this increment:
- Security registration can capture/upload a JPG/PNG visitor photo, resize client-side, and pass it into the existing `MobileCode_Visitor_CreatePass_sp` PhotoData parameter.
- Existing security/employee workflow, common factory navigation QR, browser-only route/feedback pages, and SQL token expiry logic retained.

## Run
1. Configure `test-projects/visitor-pass/functional-demo/.env` from `.env.example`.
2. Run SQL scripts `sql/01_VisitorPass_Demo.sql`, `sql/02_Navigation_And_LinkExpiry.sql`, and `functional-demo/sql/03_DemoLinks.sql` in order.
3. In `functional-demo`: `npm install`, then `npm start`.
4. Open `http://localhost:4082/visitor/staff.html`.

## Remaining integration work
This package is NOT a fully wired Studio project. The IndoorNavigationMap catalog/designer/preview from Increment 83 is retained, but Visitor Pass screens are still a standalone web demo, not persisted Studio screen records. No live SQL Server end-to-end test was possible here. SMS/WhatsApp sending requires provider integration. The demo uses plaintext mock passwords and in-memory sessions and is not production-ready.
