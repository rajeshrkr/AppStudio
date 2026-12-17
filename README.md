

## Consolidated SQL deployment (current base)

Use only the following three scripts in the `sql/` folder, in order, against a backed-up **development Studio database**:

1. `01_MobileCode_Base_Tables.sql`
2. `02_MobileCode_Base_StoredProcedures.sql` (also includes required views/functions)
3. `03_MobileCode_Base_ComponentSeed.sql` (requires an existing Admin user)

To remove the Studio objects again: `99_MobileCode_Base_DeleteStudio.sql` (preview by default; set `@Confirm = N'DELETE STUDIO'` to delete; touches only `MobileCode_` objects).

The historical modular `database/` and incremental release scripts have been excluded from this distribution. Existing database objects should be reviewed before applying scripts. REST API functionality and the Visual SP Builder are included in the full frontend/backend source. Refer to `docs/RNLCS_V9_REST_API_Integration.md` and `docs/RNLCS_V9_Visual_SP_Builder.md`.
