# Increment 82 — Functional Visitor Pass browser demo (SQL-backed)

This folder is a **standalone proof-of-concept**, included alongside the unchanged RNLCS V9 Studio. It does **not** yet register screens/components in the Studio designer or produce a React Native build.

## Run
1. Use a disposable SQL Server test database. Execute `../sql/01_VisitorPass_Demo.sql`, then `../sql/02_Navigation_And_LinkExpiry.sql`, then `sql/03_DemoLinks.sql` in that order.
2. `cd functional-demo && npm install`
3. Copy `.env.example` to `.env` and configure test SQL Server.
4. `npm start`, then visit `http://localhost:4082/visitor/staff.html`.
5. Demo users: `security1`, `emp101`, `emp102`, `emp103`; all have password `demo123` (test only).
6. Security creates a pass, assigns gate and building, then Gate In. View the navigation QR/link. Employee logs in, accepts Meet In (navigation expires), starts and ends meeting. Security Gate Out exposes the browser feedback link. Visitor submits rating; link expires.

## Boundaries
- Uses SQL Server stored procedures; no in-memory mock pass data.
- Mock message link is shown for copying. **No real SMS/WhatsApp integration**.
- Factory diagram is a demo drawing, not a verified site map.
- Login is for demo only: plaintext demo passwords, process-local sessions, no CSRF protection, no persistent session store. Do not expose publicly or use in production.
- Photo capture/upload and full Studio designer/runtime wiring remain pending.
- HTTPS and secure cookies required outside localhost. Set `COOKIE_SECURE=true`, `PUBLIC_ORIGIN` to HTTPS.
- This standalone server does not change existing Studio backend routes.
