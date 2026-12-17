# Increment 95 — SmartFactory Same-Screen Approval Refresh

- Added a data-bound `CardList` to the Quality Hold Decisions Studio screen.
- Added Plant code input and a manual Refresh case status button.
- On APPROVE, REJECT, or COMPLETE success (`MsgCode=0`), the workflow refreshes the list in place.
- Failed decisions do not refresh. If a successful decision is followed by refresh failure, a separate warning is displayed.
- Refresh also runs on screen focus.
- Reuses `MobileCode_SF_Case_List_sp` and existing Studio `Refresh` action; no new SQL patch needed.

Existing Studio project installations must update the Quality Hold Decisions screen design; the create-only import SQL must not be rerun.

Validation: Node syntax and design build checked; SQL Server and interactive Studio runtime not available here.
