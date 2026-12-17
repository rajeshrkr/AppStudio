# Increment 90 — SmartFactory 360 linked mock workflows

Run the three existing SmartFactory SQL files in order: `01_SmartFactory_Tables.sql`, `02_SmartFactory_StoredProcedures.sql`, `03_SmartFactory_MockSeed.sql`. These are consolidated, not incremental patch files. Import `SmartFactory_StudioProject.sql` as before.

## Workflow
Quality exception -> quality hold -> alert -> optional maintenance inspection -> manager decision -> event history. All actions use stored procedures and return MsgCode 0/1. Example:

```sql
EXEC MobileCode_SF_QualityException_Create_sp 'PLANT01','QC-2026-002','Sample failure','quality1',1;
EXEC MobileCode_SF_Case_List_sp 'PLANT01';
EXEC MobileCode_SF_Operations_KPI_sp 'PLANT01';
-- Substitute a returned CaseID:
EXEC MobileCode_SF_Case_Decide_sp 1,'APPROVE','manager1','Reviewed';
```

## Scope and limitations
This increment implements real mock-data SQL workflow transitions, audit history, alerts and KPI procedures. Existing Studio screen definitions remain available. The new procedures are not yet bound to Studio screen buttons, and Manrope runtime font loading is not implemented. SQL Server and Studio runtime tests have not been run. No production deployment or build mode.
