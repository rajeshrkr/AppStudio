#!/usr/bin/env node
'use strict';
/**
 * Creates the "Quick Cart Demo" project (Increment 81, app variables) in a running Studio through its REST API -
 * the same calls the Studio screens make (Admin -> Project Manager -> Developer). Nothing is written to SQL directly.
 * No SQL connection is needed: the menu is a screen variable and the cart is kept in the app.
 *
 *   node test-projects/quick-cart/setup-quick-cart.js
 *
 * Environment (defaults in brackets):
 *   STUDIO_URL [http://localhost:4000]
 *   ADMIN_USER / ADMIN_PASSWORD           [admin / Admin@123]
 *   PM_USER / PM_PASSWORD                 [pm / Pm@12345]
 *   DEV_USER / DEV_PASSWORD               [developer / Developer@123]
 *
 * Requires Node 18+ (global fetch). Re-running creates a new project.
 */
const { SCREEN_BUILDERS, APP_THEME, APP_VARIABLES } = require('./quickCartDesigns');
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
  console.log(`Quick Cart Demo setup on ${BASE}`);
  const admin = await signIn(env('ADMIN_USER', 'admin'), env('ADMIN_PASSWORD', 'Admin@123'));
  const pmName = env('PM_USER', 'pm');
  const devName = env('DEV_USER', 'developer');
  const pm = await signIn(pmName, env('PM_PASSWORD', 'Pm@12345'));
  const dev = await signIn(devName, env('DEV_PASSWORD', 'Developer@123'));

  // Admin: project + Project Manager assignment.
  const project = await api(admin, 'POST', '/projects', {
    projectName: `Quick Cart Demo ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`,
    description: 'App variables demo: a cart kept in the app (count and amount worked out in formulas).',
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

  // Project Manager: developer, app settings, SQL connection, allowed procedures, screens.
  await api(pm, 'POST', `/roles/projects/${projectId}/developers`, { userId: Number(devUser.UserID) });
  step(`Developer ${devName} assigned`);
  await api(pm, 'PUT', `/projects/${projectId}/settings`, {
    appDisplayName: 'Quick Cart',
    expoSlug: `quick-cart-${projectId}`,
    androidPackage: `com.mobilecode.quickcart${projectId}`,
    themePrimaryColor: '#e8630a',
  });
  step('App settings saved');
  // App Theme (Increment 79): keep the other device settings as stored.
  const device = (await api(pm, 'GET', `/projects/${projectId}/device-permissions`)).settings || {};
  await api(pm, 'PUT', `/projects/${projectId}/device-permissions`, {
    permissions: { ...device.permissions },
    orientation: device.orientation || 'portrait',
    reasons: { ...(device.reasons || {}) },
    ...(device.locationPolicy ? { locationPolicy: device.locationPolicy } : {}),
    appTheme: APP_THEME,
    appVariables: APP_VARIABLES,
  });
  step(`App Theme (Sunset Orange) and app variables (${APP_VARIABLES.map((v) => v.name).join(', ')}) saved`);

  const screens = {};
  for (const { key, name: screenName, description } of SCREEN_BUILDERS) {
    screens[key] = await api(pm, 'POST', `/projects/${projectId}/screens`, { screenName, description, status: 'Active' });
  }

  step(
    `Screens ${Object.values(screens)
      .map((x) => `${x.screenId} (${x.screenName})`)
      .join(', ')}`,
  );

  // Library version with every component the screens use (newest such version, or a new one); designs use its components.
  const types = usedTypes(SCREEN_BUILDERS.map((b) => b.build));
  const { masters, versionLabel } = await pinLibraryVersion({ api, admin, pm, projectId, types });
  step(`Component library ${versionLabel} (${types.join(', ')})`);
  const options = { masters };
  for (const [screen, design] of SCREEN_BUILDERS.map((b) => [screens[b.key], b.build(options)])) {
    design.screen.screenId = screen.screenId;
    const saved = await api(dev, 'PUT', `/screens/${screen.screenId}/design`, { design, comment: 'Quick Cart Demo setup', expectedVersionNo: 0 });
    step(`Design saved for ${screen.screenName || screen.screenId} (version ${saved.versionNo ?? '?'})`);
  }

  console.log(`\nDone. Open ${BASE}/projects/${projectId} and use Preview (Development).`);
  console.log('Tap menu items to fill the cart; the count and amount are worked out in the app.');
  return projectId;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`\nSetup failed: ${error.message}`);
    process.exit(1);
  });
}
module.exports = { main };
