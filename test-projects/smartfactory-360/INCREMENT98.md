# Increment 98 — Dynamic KPI binding

The Operations Workflow KPIs screen now binds all four data result sets from `MobileCode_SF_Operations_KPI_sp` to four independent published `CardList` components: workflow summary (result set 1), pending approvals (2), quality holds (3), maintenance requests (4). Result set 0 is the MsgCode/MsgDesc envelope.

The plant code defaults to `PLANT01` for mock testing. Reopening the screen or pressing Refresh loads the current database values. Existing Studio source, industrial theme, and business SQL master files are retained.

For existing projects, update the Operations KPI screen design from `designs/operations-kpi.design.json` and verify that the project's published library contains CardList. Do not rerun the create-only Studio project SQL against an existing project.

Verification: screen generator, JSON parsing, JavaScript syntax and ZIP integrity. SQL Server execution and interactive Studio preview remain unverified.
