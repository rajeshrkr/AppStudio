# API Tester (Data › API Tester)

A small Postman inside the Studio, for Admins and Project Managers: check the company Generic API, a REST endpoint or
any internal service before wiring it into screens.

- **Request**: method (GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS), address, **Params** (kept in step with the
  address), **Headers** (on/off per row), **Body** (JSON with check and Format, form urlencoded, text, XML),
  **Auth** (Bearer token, Basic, API key header), **Settings** (timeout 1–120 s, follow redirects, allow self-signed
  certificates for internal servers). Send with the button or Ctrl+Enter; Cancel stops waiting.
- **Response**: status, time, size, type, redirects, server address; **Body** pretty (coloured JSON) or raw, Copy;
  pictures shown; other binary answers are not shown; **Headers**; **Request**: what was sent and **Copy cURL**
  (secrets masked unless "Show secrets").

## Rules

- Calls go **from the Studio server** (no browser CORS limits), to **any http / https address** the server can reach.
  Because of that, only **Admin** and **Project Manager** can use it (menu and server both check).
- **Nothing is saved**: no collections, no history. Leaving the page clears it.
- Every call is in the **audit log** (module "API Tester"): user, method, host, path, status, time, size. Never the
  query string, headers or body, which may hold keys or personal data.
- At most 60 calls a minute per user; request body up to 4 MB; answers read up to 5 MB (larger ones are cut and
  marked); at most 5 redirects, and Authorization / Cookie headers are dropped when a redirect goes to another host.
- Host, Content-Length, Connection and similar headers are set by the server and cannot be typed.

## Technical

- Server: `backend/src/features/apiTester/` (`POST /api/api-tester/send`), Node http / https (no extra package).
- Page: `studio/src/features/apiTester/` (route `/tools/api-tester`; not under `/api`, which the dev server proxies).
