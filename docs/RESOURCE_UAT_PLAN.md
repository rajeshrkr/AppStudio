# RNLCS V9 — Project Resource UAT Plan

## Scope
- Project Manager: App Settings resource path, upload, list and delete project images.
- Developer: choose image resources for Image source and Screen background, save/reopen screen.
- Preview / generated app: verify PNG/JPEG/WebP data URI display, fallback behavior, and source changes.
- Employee photos: use a project-approved, authenticated photo service and employee-ID binding; **not implemented by the static resource picker**.

## Test cases (record PASS/FAIL, tester, date and evidence)

| ID | Scenario | Expected |
|---|---|---|
| RES-01 | PM sets valid relative Resource Path in App Settings | Saved within managed resource root |
| RES-02 | PM tries absolute path or ../ | Rejected |
| RES-03 | PM uploads valid PNG/JPEG/WebP | Appears in project's resource list |
| RES-04 | PM uploads wrong signature or >5 MB | Rejected |
| RES-05 | Developer views project A resources while assigned to project B only | Access denied |
| RES-06 | Developer selects image <=256 KiB in Image source | Preview renders it |
| RES-07 | Developer selects background image <=256 KiB | Preview renders it |
| RES-08 | Developer saves and reopens screen | Image remains intact |
| RES-09 | Generate Android APK and inspect logo/background offline | Image renders without Studio login |
| RES-10 | PM deletes resource used in saved screen | Embedded snapshot still renders; dependency behavior documented |
| RES-11 | Image source URL changes after previous load error | New source retries and renders |
| RES-12 | Photo API returns missing/forbidden image | No unauthorized photo disclosure; fallback shown |
| RES-13 | PM changes Resource Path with resources already present | Rejected until migration |
| RES-14 | Resource upload contains malformed or malicious payload | Rejected; no script execution |

## Release blockers
- Resource-ID references and build-time asset packaging are **not implemented**. Current design embeds images as data URIs and has a 256 KiB selection limit.
- Dynamic employee photo service and binding must be designed, implemented and security-tested separately.
- Studio frontend build, SQL Server integration, Android APK and device testing are **not performed** by this package.

## Acceptance criteria
All critical resource tests pass, no cross-project image leakage, and the generated APK shows selected static images without Studio authentication. Do not mark UAT complete based solely on source inspection.
