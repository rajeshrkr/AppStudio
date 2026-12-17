# App Monitor IST and diagnostics correction

- Monitor dates and timestamps use Asia/Kolkata (IST, UTC+05:30); UTC file storage remains unchanged.
- The backend reads both UTC date partitions overlapping a selected IST date, filters by IST day and sorts descending.
- Details opens the recorded safe metadata, including error code for new failures. Old entries cannot acquire missing metadata.
- Only `/api/` HTTP requests are logged going forward; non-API navigation is excluded. HTTP 304 records remain available through the checkbox.
- Existing role-based project access is retained. No request/response bodies, tokens, SQL values, or stack traces are exposed.
- Restart backend and frontend after deploying.
