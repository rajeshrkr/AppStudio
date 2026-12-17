# Increment 97 — Case Audit Timeline

- Updated Case Event History Studio screen to show a clearer chronological audit timeline using the approved CardList component.
- Added event status classifications for existing StatusBadge colors; newest events first.
- Prevented empty CaseID auto-load when opening the history screen.
- Updated the existing SmartFactory master stored-procedures file; no incremental SQL patch.
- Regenerated Studio screen JSON and Studio project SQL.

## Existing project migration
Run the updated `MobileCode_SF_Case_History_sp` definition in the SmartFactory business database. Update only the `case-history` screen design from `designs/case-history.design.json` through the Studio designer/import workflow. Do not rerun the create-only Studio project SQL against an existing project.

## Verification
Static JavaScript syntax and JSON checks performed. SQL Server and Studio preview execution were not available for testing.
