# MobileAppStudio — generated mobile runtime UAT (base archive update)

## Included source correction

Generator v0.12.2 automatically includes the Studio Project ID in each generated gateway execution request. The generated `app.json` already embeds `expo.extra.mobileCode.projectId`; the prior `services/apiClient.js` omitted this required field, while the server validates `projectId` in `gatewayRoutes.js`. End users never enter a project ID.

Changed files:
- `generator/app-template/services/apiClient.js`
- `generator/src/constants.js`
- `generator/tests/projectGenerator.test.js`

## Critical existing gateway constraint — NOT solved by embedding a Project ID

The existing `backend/src/features/gateway/executionService.js` requires `req.user` (Studio authentication) and calls `checkProject`. An installed app with no Studio session is denied even if it supplies a valid project ID and its operation is registered. The gateway also uses `MobileCode_GatewayOperation_GetByKeysp` and `MobileCode_ProjectSqlObjectMap_Checksp`; generated operation IDs of the form `connectionId:schema.procedure` cannot automatically execute through this registry path. Do NOT bypass authentication or grant Anonymous broad database permissions to work around this.

To complete the requested end-user experience, implement and review an application-specific authorization/session mechanism or equivalent approved design, server-side project allowlist resolution, and secure handling of the login procedure. This requires an agreed authentication contract and actual SQL procedure schemas. It is NOT implemented in this package.

## Environment configuration

Set the actual phone-reachable backend URL in Studio project configuration before generating the ZIP. `localhost` on an Android phone is the phone, not the Studio server. The generated app embeds environment URLs in `app.json`; these are not editable by an ordinary end user. No database credentials or signing keys belong in the APK.

## Tests to run

1. Generate the Certificate Approval Demo ZIP from the updated generator.
2. Inspect `app.json` for `expo.extra.mobileCode.projectId` and the correct gateway URL.
3. Inspect `services/apiClient.js` for `projectId: generatedProjectId` in `gatewayRequest`.
4. Run `npm ci --include=dev` on generated source, then Expo Doctor and EAS preview APK build.
5. Capture Android logcat if startup crashes; a missing gateway permission alone does not establish the cause of a native crash.
6. Verify backend returns explicit authorization errors and never executes an unapproved SQL procedure.

## Validation performed

Source inspection and JavaScript syntax check. Full Jest suite could not run in this environment because the generator's Jest dependencies are not installed. No live SQL Server, Android device, or EAS build was available.

## Deployment

Use this as a complete source snapshot, not a patch-only archive. Retain your existing backend `.env` separately; it has deliberately been excluded from the ZIP. Do not overwrite production secrets. No SQL migration is included because this correction changes only the generated client payload.
