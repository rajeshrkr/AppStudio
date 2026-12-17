# Generic API called directly by the app (no middle server)

Project > Execution Mode > Generic API > **How the installed app connects**:

| | Through the Studio server (default) | Directly to the Generic API |
|---|---|---|
| App calls | Studio server (`GATEWAY_PUBLIC_URL_DEV/TEST`) | Generic API URL of the build's environment |
| Studio needed at run time | yes | **no** |
| Shared Generic API key | kept on the Studio server | **not allowed** (it would be inside the APK) |
| Allowed-procedure check | Studio server | **company API** (list in DIRECT_API.md / manifest) |
| @UserID / @DeviceID | filled by the server from the session | added by the app from its own session; the API must check the token's user |
| Per-user token (e.g. `Authtoken`) | kept encrypted on the server | kept in the phone's secure storage |
| App Monitor (requests / responses) | yes | no (the company API logs) |
| Preview, Test call | Studio server | Studio server (unchanged) |

## Typical use

- Development: **Direct SP** mode, Preview and testing in the Studio.
- Build request: switch to **Generic API**, apps connect **Directly**, build. The APK calls
  `GenericApiUrlDev` (Development build), `GenericApiUrlTest` (Testing build) or `GenericApiUrlProd`.

## What the app does in direct mode

1. **Sign-in**: runs the login procedure (App sign-in) through the Generic API with `@DeviceID`. MsgCode other than
   0 = refused (the screen shows MsgDesc). On success it takes the user ID column and the user's API token (token
   column, or the token procedure), removes the token from what the screen sees, and keeps
   `{ userId, apiToken, expiresAt }` in secure storage for the session hours.
2. **Every other call**: drops any `UserID` / `DeviceID` the screen tried to send, adds the session's user and the
   install's device ID, sends the token in the per-user token header, reads the reply with the same mapping as the
   Studio server.
3. **Ends the session** (back to the login screen) when it has expired or the API refuses the token (401 / 403 /
   "Please authenticate").
4. Only the procedures the screens use are in the app; any other name is refused before a call is made.

## Rules checked by the Studio

- Saving "Directly" with a shared key (API key, Bearer, Basic) is refused, and so is exporting.
- The production Generic API URL must be https; http (office network) for Development / Testing turns on Android
  cleartext for that build.
- A per-user token header needs App sign-in with a token column.
- Only allowed project procedures can be called directly.

The export contains **DIRECT_API.md**: the procedure list and the checks the company Generic API must make.

## Database

`MobileCode_ProjectExecutionMode.AppConnection` (`STUDIO` / `DIRECT`, sql/01); `MobileCode_ProjectExecutionMode_Save_sp`
takes `@AppConnection` (NULL keeps it) and refuses DIRECT with a shared key; `_Get_sp` / `_GetSecret_sp` return it (sql/02).
