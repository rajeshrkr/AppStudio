# Increment 96 — Workflow Status Colours and History UI

- Expanded the existing reusable StatusBadge auto-tone rules for SmartFactory SQL statuses (PENDING_APPROVAL, QUALITY_HOLD, MAINTENANCE_REQUIRED, IN_PROGRESS, APPROVED, COMPLETED, REJECTED, CRITICAL).
- The generator CardList already uses StatusBadge for its `statusField`, so case lists and KPI lists inherit the colours without a new component or library release.
- Rebuilt the Studio screen designs and project SQL from the source generator.
- Existing installed projects should update affected screen designs, not rerun the create-only project SQL.
- No change to existing three SQL base files was necessary.
- Validation: Node build and ZIP integrity only; SQL Server and Studio end-to-end tests not run.
