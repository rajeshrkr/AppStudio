# Browser-only visitor pages: integration contract

Visitor does NOT use Studio/mobile app. Serve public HTTPS pages `/visitor/navigation?token=...` and `/visitor/feedback?token=...` from the backend. The browser must NEVER connect directly to SQL Server.

- GET `/api/public/visitor/navigation?token=...`: execute `MobileCode_Visitor_NavigationByToken_sp`; return only allowed fields and a generic invalid-link response when no row exists.
- GET `/api/public/visitor/feedback?token=...`: execute `MobileCode_Visitor_FeedbackStatus_sp`.
- POST `/api/public/visitor/feedback` JSON `{token,rating,remarks}`: execute `MobileCode_Visitor_FeedbackSubmit_sp` using parameters. Apply rate limits and body limits.
- Authenticated Security app: `MobileCode_Visitor_NavigationMasters_sp`, `MobileCode_Visitor_AssignNavigation_sp`, `MobileCode_Visitor_Transition_sp`. Never trust `UserCode` from a public request; derive it from authenticated session.
- Generate navigation QR from `https://YOUR-HOST/visitor/navigation?token=<NavigationToken>` after gate-in; create feedback URL from FeedbackToken after gate-out. Tokens are secrets: redact in logs, set Referrer-Policy: no-referrer, Cache-Control: no-store, HTTPS only.
- Demo factory map asset `/visitor-assets/factory-map-demo.svg` is a placeholder; replace with approved site map. RoutePoints are [x,y] percentages (0..100) and should be rendered as SVG polyline over map with `preserveAspectRatio="none"` if coordinates are normalized to the image.
- Messaging provider is NOT configured. Preview/copy links from the Security app in mock mode only; SMS/WhatsApp requires approved provider integration.

Note: The SQL migration and integration contract are provided, but browser endpoints, Studio components, and generated app screens are not yet wired. Execute SQL on disposable test DB and verify procedures before production use.
