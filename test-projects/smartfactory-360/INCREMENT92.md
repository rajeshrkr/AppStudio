# Increment 92 — SmartFactory Studio data-bound views

## Changes
- Quality and Maintenance Cases screen: CardList displays second result set of `MobileCode_SF_Case_List_sp`, with case status, type, reference, and case ID.
- Operations Workflow KPIs screen: CardList displays second result set of `MobileCode_SF_Operations_KPI_sp`.
- Both screens request data on focus and retain manual Refresh/Load actions.
- SQL KPI result adds display-oriented columns while retaining original numeric KPI columns.
- Regenerated Studio project SQL and screen designs from `smartFactoryDesigns.js`.

## Install
For a fresh test DB, run the three SmartFactory SQL files in order, then run `SmartFactory_StudioProject.sql` in the Studio database after setting the connection variables. The Studio project script is create-only and should NOT be rerun against an existing project. For an existing project, update the two screen designs using the Studio designer and apply the updated `MobileCode_SF_Operations_KPI_sp` definition in the business database.

## Limitations
- CardList provides a summary display, not individual KPI tiles or a workflow history grid.
- On-focus reload is configured, but post-action automatic refresh on the same screen is not implemented.
- No database execution or end-to-end preview validation was possible in this environment.
