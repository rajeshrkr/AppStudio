# RNLCS V9 — Studio database vs MockDB

## Studio database (configured Studio connection)
Execute `sql/01_MobileCode_Base_Tables.sql`, `sql/02_MobileCode_Base_StoredProcedures.sql`, and `sql/03_MobileCode_Base_ComponentSeed.sql` **only in the Studio database** after reviewing the scripts and their prerequisites. These are the system's `MobileCode_` metadata objects (users, projects, screens, component library, permissions, configuration and status). Do not execute these files in MockDB. The Studio database name is environment-specific.

## Mock database (`MobileCode_MockDB`)
Execute AI-generated `MobileCode_Mock_` application SQL **only in the isolated `MobileCode_MockDB`** after Project Manager acceptance and manual SQL review. These scripts create mock application tables, CRUD/list stored procedures, and fictional seed records. Generated SQL now checks `DB_NAME()` before creating objects; selecting the wrong database raises SQL error 51000. The separate verification script checks for missing mock objects, but does not yet validate parameter or result-set contracts.

## Procedure and runtime boundaries
Studio backend metadata routes use the configured Studio connection. A future MockDB execution gateway must use a **separate** least-privilege MockDB connection, validate the project and procedure allowlist, and never fall back to Studio or production connections. The current export flow generates scripts but does not yet execute MockDB procedures or provide database-backed UAT preview.

## Execution order
1. Install or update Studio system objects in Studio DB using the three master SQL files.
2. Configure the separate MockDB environment under Admin settings (runtime wiring remains pending).
3. PM reviews and accepts an AI Studio blueprint, exports mock SQL and manifest.
4. PM selects `MobileCode_MockDB`, reviews and executes mock SQL, then runs verification SQL.
5. Only after connection and object-contract validation may database-backed UAT preview be enabled (pending implementation).

## Security
Never run AI-generated scripts on a production or Studio database. Do not give the AI generator database credentials. A database name guard is a defense in depth, not a replacement for permissions and manual review. Do not log secrets or sensitive request bodies to console or monitor files.
