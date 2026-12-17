#!/usr/bin/env node
'use strict';
/**
 * Creates the "CineQuick API" project in a running Studio through its REST API (Admin -> Project Manager -> Developer):
 * project, App Theme and variables, the 14 REST endpoints, optional API credential, 7 screens and their designs.
 * No SQL connection and no stored procedures: every screen calls an approved REST endpoint.
 *
 *   API_BASE_URL=https://api.example.com/cinequick node test-projects/cine-quick-api/setup-cine-quick-api.js
 *
 * Environment (defaults in brackets):
 *   API_BASE_URL (required)   public HTTPS URL of the API, no port, no query (Studio refuses http, IPs and localhost)
 *   API_TOKEN (optional)      Bearer token of the API; saved encrypted on every endpoint, never in a design
 *   STUDIO_URL [http://localhost:4000]
 *   ADMIN_USER / ADMIN_PASSWORD [admin / Admin@123]    PM_USER / PM_PASSWORD [pm / Pm@12345]
 *   DEV_USER / DEV_PASSWORD [developer / Developer@123]
 *
 * Requires Node 18+. Re-running creates a new project (and registers the endpoints again for it).
 */
const { SCREEN_BUILDERS, APP_THEME, APP_VARIABLES, ENDPOINTS } = require('./cineQuickApiDesigns');
const { usedTypes, pinLibraryVersion } = require('../libraryVersion');

const env = (name, fallback) => (process.env[name] === undefined || process.env[name] === '' ? fallback : process.env[name]);
const BASE = env('STUDIO_URL', 'http://localhost:4000').replace(/\/$/, '');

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
  const apiBase = env('API_BASE_URL');
  if (!apiBase) throw new Error('Set API_BASE_URL to the public HTTPS URL of the CineQuick API (see README).');
  if (!/^https:\/\/[^/:?#]+\.[^/:?#]+(\/[^?#]*)?$/.test(apiBase)) throw new Error('API_BASE_URL must be https://host/optional-path (no port, no query) on a public host name.');
  console.log(`CineQuick API setup on ${BASE}`);
  const admin = await signIn(env('ADMIN_USER', 'admin'), env('ADMIN_PASSWORD', 'Admin@123'));
  const pmName = env('PM_USER', 'pm');
  const devName = env('DEV_USER', 'developer');
  const pm = await signIn(pmName, env('PM_PASSWORD', 'Pm@12345'));
  const dev = await signIn(devName, env('DEV_PASSWORD', 'Developer@123'));

  const project = await api(admin, 'POST', '/projects', {
    projectName: `CineQuick API ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`,
    description: 'Movie ticket booking on REST endpoints: movies, show times, seat selection, payment, QR ticket, cancellation.',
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
  await api(pm, 'POST', `/roles/projects/${projectId}/developers`, { userId: Number(devUser.UserID) });
  step(`Project Manager ${pmName} and Developer ${devName} assigned`);

  await api(pm, 'PUT', `/projects/${projectId}/settings`, {
    appDisplayName: 'CineQuick',
    expoSlug: `cine-quick-api-${projectId}`,
    androidPackage: `com.mobilecode.cinequickapi${projectId}`,
    themePrimaryColor: '#d81b4a',
  });
  const device = (await api(pm, 'GET', `/projects/${projectId}/device-permissions`)).settings || {};
  await api(pm, 'PUT', `/projects/${projectId}/device-permissions`, {
    permissions: { ...device.permissions },
    orientation: device.orientation || 'portrait',
    reasons: { ...(device.reasons || {}) },
    ...(device.locationPolicy ? { locationPolicy: device.locationPolicy } : {}),
    appTheme: APP_THEME,
    appVariables: APP_VARIABLES,
  });
  step(`App settings, App Theme and app variables (${APP_VARIABLES.map((v) => v.name).join(', ')}) saved`);

  // REST endpoints (Project Manager). The token, when given, is stored encrypted per endpoint.
  const endpointIds = {};
  for (const e of ENDPOINTS) {
    const saved = await api(pm, 'POST', `/project-api/${projectId}/endpoints`, { endpointName: e.name, baseUrl: apiBase.replace(/\/$/, ''), method: e.method, path: e.path, timeoutSeconds: 30 });
    const item = saved.item || {};
    const id = Number(item.EndpointID || item.endpointId);
    if (!id) throw new Error(`Endpoint ${e.name} was saved but its ID was not returned.`);
    endpointIds[e.key] = id;
    if (process.env.API_TOKEN) await api(pm, 'PUT', `/project-api/${projectId}/endpoints/${id}/credential`, { authType: 'Bearer', secret: process.env.API_TOKEN });
  }
  step(`${ENDPOINTS.length} REST endpoints registered on ${apiBase}${process.env.API_TOKEN ? ' (Bearer token saved)' : ''}`);

  const screens = {};
  for (const { key, name: screenName, description } of SCREEN_BUILDERS) {
    screens[key] = await api(pm, 'POST', `/projects/${projectId}/screens`, { screenName, description, status: 'Active' });
  }
  step(`Screens ${Object.values(screens).map((x) => `${x.screenId} (${x.screenName})`).join(', ')}`);

  const types = usedTypes(SCREEN_BUILDERS.map((b) => b.build));
  const { masters, versionLabel } = await pinLibraryVersion({ api, admin, pm, projectId, types });
  step(`Component library ${versionLabel} (${types.join(', ')})`);
  for (const b of SCREEN_BUILDERS) {
    const screen = screens[b.key];
    const design = b.build({ masters, endpointIds });
    design.screen.screenId = screen.screenId;
    const saved = await api(dev, 'PUT', `/screens/${screen.screenId}/design`, { design, comment: 'CineQuick API setup', expectedVersionNo: 0 });
    step(`Design saved for ${screen.screenName || screen.screenId} (version ${saved.versionNo ?? '?'})`);
  }

  console.log(`\nDone. Open ${BASE}/projects/${projectId} and use Preview (Development).`);
  console.log('Sign in with 9876543210 (demo customer Priya) or any 10-digit mobile number starting 6-9.');
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`\nSetup failed: ${error.message}`);
    process.exit(1);
  });
}
module.exports = { main };
