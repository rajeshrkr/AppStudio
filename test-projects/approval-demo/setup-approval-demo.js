#!/usr/bin/env node
'use strict';
/**
 * Creates the "Certificate Approval Demo" project in a running Studio through its REST API - the same calls the
 * Studio screens make (Admin -> Project Manager -> Developer). Nothing is written to SQL directly.
 *
 *   node test-projects/approval-demo/setup-approval-demo.js
 *
 * Environment (defaults in brackets):
 *   STUDIO_URL [http://localhost:4000]
 *   ADMIN_USER / ADMIN_PASSWORD           [admin / Admin@123]
 *   PM_USER / PM_PASSWORD                 [pm / Pm@12345]
 *   DEV_USER / DEV_PASSWORD               [developer / Developer@123]
 *   DEMO_SQL_SERVER, DEMO_SQL_PORT [1433], DEMO_SQL_DATABASE, DEMO_SQL_USER, DEMO_SQL_PASSWORD,
 *   DEMO_SQL_ENCRYPT [true], DEMO_SQL_TRUST_CERT [false]
 *     -> development database where sql/ApprovalDemo.sql was run. If DEMO_SQL_SERVER is not set, the first
 *        existing connection of the project is used (add one in Projects > App Settings first).
 *   DEMO_SQL_SCHEMA [dbo]
 *
 * Requires Node 18+ (global fetch). Re-running creates a new project.
 */
const { loginDesign, approvalsDesign, detailsDesign, PROCEDURES } = require('./approvalDemoDesigns');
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
  console.log(`Certificate Approval Demo setup on ${BASE}`);
  const admin = await signIn(env('ADMIN_USER', 'admin'), env('ADMIN_PASSWORD', 'Admin@123'));
  const pmName = env('PM_USER', 'pm');
  const devName = env('DEV_USER', 'developer');
  const pm = await signIn(pmName, env('PM_PASSWORD', 'Pm@12345'));
  const dev = await signIn(devName, env('DEV_PASSWORD', 'Developer@123'));

  // Admin: project + Project Manager assignment.
  const project = await api(admin, 'POST', '/projects', {
    projectName: `Certificate Approval Demo ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`,
    description: 'Test project: approver sign in, pending certificate list, approval details with AUTHORIZE / Return, documents and approval trail.',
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
    appDisplayName: 'Certificate Approvals',
    expoSlug: `approval-demo-${projectId}`,
    androidPackage: `com.mobilecode.approvaldemo${projectId}`,
    themePrimaryColor: '#1a5fd0',
  });
  step('App settings saved');

  let connectionId;
  if (process.env.DEMO_SQL_SERVER) {
    const saved = await api(pm, 'POST', `/project-sql-objects/${projectId}/connections`, {
      dataSourceName: 'Approval Demo DB',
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

  const screens = {};
  for (const [key, screenName, description] of [
    ['login', 'Approver Sign In', 'Approver ID and password.'],
    ['approvals', 'Pending Approvals', 'Certificates waiting for the signed-in approver.'],
    ['details', 'Approval Details', 'Certificate details, documents, approval trail, AUTHORIZE / Return.'],
  ]) {
    screens[key] = await api(pm, 'POST', `/projects/${projectId}/screens`, { screenName, description, status: 'Active' });
  }
  step(
    `Screens ${Object.values(screens)
      .map((x) => `${x.screenId} (${x.screenName})`)
      .join(', ')}`,
  );

  // Library version with every component the screens use (newest such version, or a new one); designs use its components.
  const types = usedTypes([loginDesign, approvalsDesign, detailsDesign]);
  const { masters, versionLabel } = await pinLibraryVersion({ api, admin, pm, projectId, types });
  step(`Component library ${versionLabel} (${types.join(', ')})`);
  const options = { connectionId: Number(connectionId), masters, schema: SCHEMA };
  for (const [screen, design] of [
    [screens.login, loginDesign(options)],
    [screens.approvals, approvalsDesign(options)],
    [screens.details, detailsDesign(options)],
  ]) {
    design.screen.screenId = screen.screenId;
    const saved = await api(dev, 'PUT', `/screens/${screen.screenId}/design`, { design, comment: 'Certificate Approval Demo setup', expectedVersionNo: 0 });
    step(`Design saved for ${screen.screenName || screen.screenId} (version ${saved.versionNo ?? '?'})`);
  }

  console.log(`\nDone. Open ${BASE}/projects/${projectId} and use Preview (Development).`);
  console.log('Demo approvers: M01625 / Approve@123, M02210 / Approve@123, M09999 / Approve@123 (disabled).');
  return projectId;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`\nSetup failed: ${error.message}`);
    process.exit(1);
  });
}
module.exports = { main };
