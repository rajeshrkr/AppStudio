# MobileAppStudio — IT-friendly error handling

## Implemented
- SQL business THROW 50400/50403/50404/50409/50414 mapped to 400/403/404/409 and safe messages.
- SQL internal identifiers and executable SQL text are not forwarded to users.
- Shared ErrorAlert shows error code, validation details and correlation ID.
- Build Requests uses the structured error object instead of dropping metadata.
- Build request remarks are preserved when submission fails.

## Deployment
1. Stop the existing backend and Studio UI.
2. Back up your current deployment and database.
3. Replace source with this consolidated package; retain environment-specific secrets.
4. Install dependencies as normally required by your project and restart.
5. Test Build Request submission against a project with an active request. Expected: HTTP 409 with meaningful conflict text, not HTTP 500.
6. Check Studio App Monitor by correlation ID for unexpected errors.

## Security boundary
Raw SQL, SP names, server stack traces, credentials, and token values must remain server-side. Unknown errors continue to return a safe generic message with a correlation ID. Only explicitly recognized business validations are exposed. Existing approval/build status logic is unchanged.

## Validation status
Backend syntax checked. Live SQL Server and Expo EAS integration were not tested here.
