#!/usr/bin/env node
'use strict';
/**
 * Creates the "Employee Demo" project in a running Studio through its REST API - the same calls the
 * Studio screens make (Admin -> Project Manager -> Developer). Nothing is written to SQL directly.
 *
 *   node test-projects/employee-demo/setup-employee-demo.js
 *
 * Environment (defaults in brackets):
 *   STUDIO_URL [http://localhost:4000]
 *   ADMIN_USER / ADMIN_PASSWORD           [admin / Admin@123]
 *   PM_USER / PM_PASSWORD                 [pm / Pm@12345]
 *   DEV_USER / DEV_PASSWORD               [developer / Developer@123]
 *   DEMO_SQL_SERVER, DEMO_SQL_PORT [1433], DEMO_SQL_DATABASE, DEMO_SQL_USER, DEMO_SQL_PASSWORD,
 *   DEMO_SQL_ENCRYPT [true], DEMO_SQL_TRUST_CERT [false]
 *     -> development database where sql/01 and sql/02 were run. If DEMO_SQL_SERVER is not set, the first
 *        existing connection of the project is used (add one in Projects > App Settings first).
 *   DEMO_SQL_SCHEMA [dbo]
 *
 * Requires Node 18+ (global fetch). Re-running creates a new project.
 */
const { loginDesign, employeeDesign, PROCEDURES } = require('./employeeDemoDesigns');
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
  console.log(`Employee Demo setup on ${BASE}`);
  const admin = await signIn(env('ADMIN_USER', 'admin'), env('ADMIN_PASSWORD', 'Admin@123'));
  const pmName = env('PM_USER', 'pm');
  const devName = env('DEV_USER', 'developer');
  const pm = await signIn(pmName, env('PM_PASSWORD', 'Pm@12345'));
  const dev = await signIn(devName, env('DEV_PASSWORD', 'Developer@123'));

  // Admin: project + Project Manager assignment.
  const project = await api(admin, 'POST', '/projects', {
    projectName: `Employee Demo ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`,
    description: 'Test project: login (user ID + password) and employee form (name, salary, department) with server-side validation messages.',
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
    appDisplayName: 'Employee Demo',
    expoSlug: `employee-demo-${projectId}`,
    androidPackage: `com.mobilecode.employeedemo${projectId}`,
    themePrimaryColor: '#1a5fd0',
  });
  step('App settings saved');

  let connectionId;
  if (process.env.DEMO_SQL_SERVER) {
    const saved = await api(pm, 'POST', `/project-sql-objects/${projectId}/connections`, {
      dataSourceName: 'Employee Demo DB',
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
  step(`SQL connection ${connectionId}`);
  for (const procedure of PROCEDURES) {
    await api(pm, 'POST', `/project-sql-objects/${projectId}/allowed-procedures`, { connectionId: Number(connectionId), schema: SCHEMA, procedure });
  }
  step(`Allowed: ${PROCEDURES.join(', ')}`);

  const loginScreen = await api(pm, 'POST', `/projects/${projectId}/screens`, {
    screenName: 'Login',
    description: 'User ID and password sign in.',
    status: 'Active',
  });
  const employeeScreen = await api(pm, 'POST', `/projects/${projectId}/screens`, {
    screenName: 'Employee',
    description: 'Add an employee: name, salary, department.',
    status: 'Active',
  });
  step(`Screens ${loginScreen.screenId} (Login), ${employeeScreen.screenId} (Employee)`);

  // Library version with every component the screens use (newest such version, or a new one); designs use its components.
  const types = usedTypes([loginDesign, employeeDesign]);
  const { masters, versionLabel } = await pinLibraryVersion({ api, admin, pm, projectId, types });
  step(`Component library ${versionLabel} (${types.join(', ')})`);
  const options = { connectionId: Number(connectionId), masters, schema: SCHEMA };
  for (const [screen, design] of [
    [loginScreen, loginDesign(options)],
    [employeeScreen, employeeDesign(options)],
  ]) {
    design.screen.screenId = screen.screenId;
    const saved = await api(dev, 'PUT', `/screens/${screen.screenId}/design`, { design, comment: 'Employee Demo setup', expectedVersionNo: 0 });
    step(`Design saved for ${screen.screenName || screen.screenId} (version ${saved.versionNo ?? '?'})`);
  }

  console.log(`\nDone. Open ${BASE}/projects/${projectId} and use Preview (Development).`);
  console.log('Demo logins: admin / Admin@123, test / Test@123, blocked / Blocked@123 (disabled).');
  return projectId;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`\nSetup failed: ${error.message}`);
    process.exit(1);
  });
}
module.exports = { main };
