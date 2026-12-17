# RNLCS V9 REST API Integration — Phase 1

This release adds a Project Manager-only, project-scoped REST/JSON endpoint registry. The SQL metadata table and stored procedures are included in both modular scripts and consolidated master SQL files.

## Scope delivered
- Project selector, endpoint registration/list/disable UI
- Authenticated backend routes `/api/project-api/:projectId/endpoints` (GET/POST) and `/:endpointId` (DELETE)
- Project access checks and server-side input validation
- HTTPS public-hostname configuration guard (configuration-time only)
- No credentials or secrets in endpoint records

## Not yet implemented
- HTTP execution gateway, API authentication, credential encryption, DNS/IP verification and redirect blocking at execution time
- Action Designer API selection, request/response mapping, API test and runtime preview
- API calls from generated React Native applications

**Security:** Do not use saved endpoints for execution until a server-side allowlisted HTTP gateway implements DNS resolution checks, network egress restrictions, redirect denial, timeout and response-size limits, secure secret storage and monitor redaction. Config-time hostname checks alone are not sufficient SSRF protection.

## Installation
Run the consolidated tables master before the consolidated procedures master in a development Studio DB. Existing project permissions apply. No mock DB changes.
