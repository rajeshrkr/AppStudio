# Build Request Rebuild (Administrator)

Failed requests display **Rebuild ZIP**, using the existing build endpoint and BuildRequestID. Approval remains unchanged. SQL Start_sp atomically permits Approved/Failed, rechecks development eligibility, sets Building, and records an attempt. Finish_sp records success/failure. Simultaneous retries are blocked by UPDLOCK/HOLDLOCK.

## Existing database upgrade
Run `sql/04_MobileCode_BuildRequest_Rebuild_Migration.sql` against the Studio database before restarting backend. Fresh database uses updated `01` and `02` scripts. Do not run the fresh-install scripts on an existing database without reviewing their other contents.

## Tests
1. Admin sees Rebuild ZIP for Failed request #8.
2. Click Rebuild ZIP: same request ID, attempts increment; success downloads ZIP.
3. On generation failure: status Failed again, another retry available.
4. Concurrent retry: only one build starts.
5. Project Manager cannot invoke the Admin endpoint.
6. Pending/Rejected/Completed cannot be rebuilt.

No APK is built by this feature: it retries source ZIP generation only.
