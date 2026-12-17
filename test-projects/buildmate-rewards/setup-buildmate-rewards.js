#!/usr/bin/env node
'use strict';
/**
 * Creates the "BuildMate Rewards" project (coupon scan, points, cash wallet, rewards) in a running Studio through its
 * REST API - the same calls the Studio screens make (Admin -> Project Manager -> Developer). Nothing is written to
 * SQL directly. The project runs in **Generic API** mode: the company API runs the procedures.
 *
 *   node test-projects/buildmate-rewards/setup-buildmate-rewards.js
 *
 * Environment (defaults in brackets):
 *   STUDIO_URL [http://localhost:4000]
 *   ADMIN_USER / ADMIN_PASSWORD           [admin / Admin@123]
 *   PM_USER / PM_PASSWORD                 [pm / Pm@12345]
 *   DEV_USER / DEV_PASSWORD               [developer / Developer@123]
 *   GENERIC_API_URL      the company Generic API for Development (required), e.g. https://api.example.com/generic
 *                        (the reference API in api/server.js, behind HTTPS)
 *   GENERIC_API_KEY      optional: sent as header X-API-Key (stored encrypted on the Studio server, never in the app)
 *   DEMO_SQL_SERVER, DEMO_SQL_PORT [1433], DEMO_SQL_DATABASE, DEMO_SQL_USER, DEMO_SQL_PASSWORD,
 *   DEMO_SQL_ENCRYPT [true], DEMO_SQL_TRUST_CERT [false]
 *     -> test database where sql/BuildMateRewards.sql was run. The Studio reads the procedure list and parameters from
 *        it (allowed list); the app's calls go to the Generic API. If DEMO_SQL_SERVER is not set, the project's first
 *        existing connection is used.
 *   DEMO_SQL_SCHEMA [dbo]
 *
 * Requires Node 18+ (global fetch). Re-running creates a new project.
 */
const { SCREEN_BUILDERS, APP_THEME, APP_VARIABLES, APP_SIGN_IN, DEVICE_PERMISSIONS, PERMISSION_REASONS, PROCEDURES } = require('./buildMateDesigns');
const { usedTypes, pinLibraryVersion } = require('../libraryVersion');

const env = (name, fallback) => (process.env[name] === undefined || process.env[name] === '' ? fallback : process.env[name]);
const BASE = env('STUDIO_URL', 'http://localhost:4000').replace(/\/$/, '');
const SCHEMA = env('DEMO_SQL_SCHEMA', 'dbo');

async function api(token, method, path, body) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const message = (data && data.error && (data.error.message || data.error.code)) || text || res.statusText;
    const details = data && data.error && data.error.details ? `\n${JSON.stringify(data.error.details, null, 2)}` : '';
    throw new Error(`${method} ${path} -> ${res.status}: ${message}${details}`);
  }
  return data;
}

async function signIn(userName, password) {
  const r = await api(null, 'POST', '/auth/login', { userName, password });
  const token = r.token || r.accessToken;
  if (!token) throw new Error(`Sign in as ${userName} returned no token.`);
  return token;
}

const step = (text) => console.log(`- ${text}`);

async function main() {
  const genericApiUrl = env('GENERIC_API_URL');
  if (!genericApiUrl) throw new Error('Set GENERIC_API_URL to the company Generic API (Development).');
  console.log(`BuildMate Rewards setup on ${BASE}`);
  const admin = await signIn(env('ADMIN_USER', 'admin'), env('ADMIN_PASSWORD', 'Admin@123'));
  const pmName = env('PM_USER', 'pm');
  const devName = env('DEV_USER', 'developer');
  const pm = await signIn(pmName, env('PM_PASSWORD', 'Pm@12345'));
  const dev = await signIn(devName, env('DEV_PASSWORD', 'Developer@123'));

  // Admin: project + Project Manager assignment.
  const project = await api(admin, 'POST', '/projects', {
    projectName: `BuildMate Rewards ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`,
    description: 'Loyalty app for masons and contractors: scan bag coupons, earn points and cash, claim to bank, redeem rewards, KYC (PAN, Aadhaar).',
    status: 'Active',
  });
  const projectId = project.projectId;
  step(`Project ${projectId} created`);
  const users = await api(admin, 'GET', '/roles/users');
  const list = Array.isArray(users) ? users : users.items || [];
  const findUser = (name) => list.find((u) => String(u.UserName).toLowerCase() === name.toLowerCase());
  const pmUser = findUser(pmName);
  const devUser = findUser(devName);
  if (!pmUser || !devUser) throw new Error(`Users "${pmName}" and "${devName}" must exist (Admin > Users).`);
  await api(admin, 'POST', `/roles/projects/${projectId}/managers`, { userId: Number(pmUser.UserID) });
  step(`Project Manager ${pmName} assigned`);

  // Project Manager: developer, app settings, device permissions, theme, SQL connection, allowed list, Generic API.
  await api(pm, 'POST', `/roles/projects/${projectId}/developers`, { userId: Number(devUser.UserID) });
  step(`Developer ${devName} assigned`);
  await api(pm, 'PUT', `/projects/${projectId}/settings`, {
    appDisplayName: 'BuildMate Rewards',
    expoSlug: `buildmate-rewards-${projectId}`,
    androidPackage: `com.mobilecode.buildmate${projectId}`,
    themePrimaryColor: APP_THEME.colors.primary,
  });
  step('App settings saved');
  const device = (await api(pm, 'GET', `/projects/${projectId}/device-permissions`)).settings || {};
  await api(pm, 'PUT', `/projects/${projectId}/device-permissions`, {
    permissions: { ...device.permissions, ...DEVICE_PERMISSIONS },
    orientation: device.orientation || 'portrait',
    reasons: { ...(device.reasons || {}), ...PERMISSION_REASONS },
    ...(device.locationPolicy ? { locationPolicy: device.locationPolicy } : {}),
    appTheme: APP_THEME,
    appVariables: APP_VARIABLES,
  });
  step('Camera permission (QR scanner), App Theme (navy and gold) and app variables saved');

  let connectionId;
  if (process.env.DEMO_SQL_SERVER) {
    const saved = await api(pm, 'POST', `/project-sql-objects/${projectId}/connections`, {
      dataSourceName: 'BuildMate Rewards DB',
      server: env('DEMO_SQL_SERVER'),
      port: Number(env('DEMO_SQL_PORT', 1433)),
      database: env('DEMO_SQL_DATABASE'),
      user: env('DEMO_SQL_USER'),
      password: env('DEMO_SQL_PASSWORD'),
      encrypt: env('DEMO_SQL_ENCRYPT', 'true') === 'true',
      trustServerCertificate: env('DEMO_SQL_TRUST_CERT', 'false') === 'true',
    });
    connectionId = saved.ConnectionID || saved.connectionId;
  }
  if (!connectionId) {
    const conns = await api(pm, 'GET', `/project-sql-objects/${projectId}/connections`);
    const first = (conns.items || [])[0];
    if (!first) throw new Error('No SQL connection: set DEMO_SQL_SERVER etc., or add one in Projects > App Settings.');
    connectionId = first.ConnectionID;
  }
  step(`SQL connection ${connectionId} (procedure list and parameters)`);
  for (const procedure of PROCEDURES) {
    await api(pm, 'POST', `/project-sql-objects/${projectId}/allowed-procedures`, { connectionId: Number(connectionId), schema: SCHEMA, procedure });
  }
  step(`Allowed: ${PROCEDURES.length} procedures`);

  // Generic API: the company API runs the procedures; the key stays on the Studio server.
  const key = env('GENERIC_API_KEY');
  await api(pm, 'PUT', `/projects/${projectId}/execution-mode`, {
    mode: 'GENERIC_API',
    genericApiUrlDev: genericApiUrl,
    authType: key ? 'ApiKey' : 'None',
    ...(key ? { authHeaderName: 'X-API-Key', secret: key } : {}),
  });
  step(`Execution mode: Generic API (${genericApiUrl}${key ? ', X-API-Key' : ''})`);
  // App sign-in: the server opens the session after the login procedure and fills @UserID / @DeviceID in every call.
  await api(pm, 'PUT', `/projects/${projectId}/app-signin/settings`, {
    enabled: true,
    operationKey: `${connectionId}:${SCHEMA}.${APP_SIGN_IN.procedure}`,
    userIdColumn: APP_SIGN_IN.userIdColumn,
    sessionHours: APP_SIGN_IN.sessionHours,
  });
  step(`App sign-in: ${APP_SIGN_IN.procedure} -> user ID column ${APP_SIGN_IN.userIdColumn}, ${APP_SIGN_IN.sessionHours} hours`);

  const screens = {};
  for (const { key: screenKey, name: screenName, description } of SCREEN_BUILDERS) {
    screens[screenKey] = await api(pm, 'POST', `/projects/${projectId}/screens`, { screenName, description, status: 'Active' });
  }
  step(`Screens ${Object.values(screens).map((x) => `${x.screenId} (${x.screenName})`).join(', ')}`);

  // Library version with every component the screens use (newest such version, or a new one).
  const types = usedTypes(SCREEN_BUILDERS.map((b) => b.build));
  const { masters, versionLabel } = await pinLibraryVersion({ api, admin, pm, projectId, types });
  step(`Component library ${versionLabel} (${types.join(', ')})`);
  const options = { connectionId: Number(connectionId), masters, schema: SCHEMA };
  for (const [screen, design] of SCREEN_BUILDERS.map((b) => [screens[b.key], b.build(options)])) {
    design.screen.screenId = screen.screenId;
    const saved = await api(dev, 'PUT', `/screens/${screen.screenId}/design`, { design, comment: 'BuildMate Rewards setup', expectedVersionNo: 0 });
    step(`Design saved for ${screen.screenName || screen.screenId} (version ${saved.versionNo ?? '?'})`);
  }

  console.log(`\nDone. Open ${BASE}/projects/${projectId} and use Preview (Development).`);
  console.log('Sign in with 9876543210 (demo member Parthipan). Demo coupons: BMA900001 ... BMD900050.');
  return projectId;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`\nSetup failed: ${error.message}`);
    process.exit(1);
  });
}
module.exports = { main };
