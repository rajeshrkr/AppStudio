# Increment 94 — SmartFactory KPI Tiles

This increment adds three data-bound KPI cards to the Operations Workflow KPIs Studio screen: Pending approvals, Quality holds, and Maintenance requests. The existing summary remains.

The procedure `MobileCode_SF_Operations_KPI_sp` returns the MsgCode status dataset followed by four datasets: summary and three metric rows. The Studio screen binds each result dataset to a separate approved CardList component.

## Apply to an existing Studio project
1. Update `MobileCode_SF_Operations_KPI_sp` from `sql/02_SmartFactory_StoredProcedures.sql`.
2. Update the existing `operations-kpi` screen design with `designs/operations-kpi.design.json` through the Studio designer/import workflow.
3. Verify the project datasource mapping replaces `__CONN__` and `__SCHEMA__` placeholders and that `PLANT01` is supplied in Plant code.
4. Test screen refresh, the four datasets and their card bindings in Studio preview.

The project creation SQL is retained unchanged; do not rerun it on an existing Studio project. The new KPI screen design must be imported/updated separately.

## Validation limits
JSON parsing and ZIP integrity verified; SQL Server execution and Studio preview not tested. No claim of automatic same-screen refresh or custom status-color rendering.
