#!/usr/bin/env node
'use strict';

/**
 * Stand-in for the EAS command-line tool (tests only; EAS_CLI_PATH points here).
 * Writes every call to $FAKE_EAS_LOG (args, cwd, a few env vars). FAKE_EAS_FAIL=<command> makes that command fail.
 *   init   -> links the app: writes expo.extra.eas.projectId into app.json
 *   build  -> prints one queued build as JSON
 *   whoami -> prints the account
 */
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const command = args[0];
/** app.json's Android Google Maps key (what the APK's map uses). */
function googleMapsKey() {
  try {
    const app = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'app.json'), 'utf8'));
    const expo = app.expo || app;
    return (expo.android && expo.android.config && expo.android.config.googleMaps && expo.android.config.googleMaps.apiKey) || null;
  } catch {
    return null;
  }
}
/** env of the chosen eas.json build profile (what EAS sends to the cloud build). */
function profileEnv() {
  if (args.indexOf('--profile') < 0) return undefined;
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'eas.json'), 'utf8')).build[args[args.indexOf('--profile') + 1]].env || {};
  } catch {
    return undefined;
  }
}
if (process.env.FAKE_EAS_LOG) {
  fs.appendFileSync(
    process.env.FAKE_EAS_LOG,
    `${JSON.stringify({ args, cwd: process.cwd(), noVcs: process.env.EAS_NO_VCS, projectRoot: process.env.EAS_PROJECT_ROOT, ci: process.env.CI, hasToken: Boolean(process.env.EXPO_TOKEN), files: fs.readdirSync(process.cwd()), profileEnv: profileEnv(), googleMapsKey: googleMapsKey() })}\n`,
  );
}
// FAKE_EAS_HANG=<command>: that command prints nothing and never ends (a blocked connection to Expo).
if (process.env.FAKE_EAS_HANG === command) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); // blocks until killed
if (process.env.FAKE_EAS_FAIL === command) {
  process.stderr.write(`Something went wrong in ${command}\nToken was ${process.env.EXPO_TOKEN}\nPlease check your project.\n`);
  process.exit(1);
}
if (command === '--version') {
  process.stdout.write('eas-cli/27.10.0 fake\n');
  process.exit(0);
}
if (!process.env.EXPO_TOKEN) {
  process.stderr.write('An Expo user account is required to proceed.\n');
  process.exit(1);
}
const appJsonPath = path.join(process.cwd(), 'app.json');
// Like the real tool: reading app.json loads its plugins, which must be installed.
if ((command === 'init' || command === 'build') && !fs.existsSync(path.join(process.cwd(), 'node_modules', 'expo-router', 'package.json'))) {
  process.stderr.write(`Failed to resolve plugin for module "expo-router" relative to "${process.cwd()}". Do you have node modules installed?\n`);
  process.exit(1);
}
/** bld-0001 for request #1 attempt 1, bld-0002-2 for request #2 attempt 2 (from the --message text). */
function buildId() {
  const m = /request #(\d+), attempt (\d+)/.exec(args[args.indexOf('--message') + 1] || '');
  if (!m) return 'bld-0001';
  return `bld-${m[1].padStart(4, '0')}${m[2] === '1' ? '' : `-${m[2]}`}`;
}
if (command === 'whoami') {
  process.stdout.write('studio-bot\n');
} else if (command === 'init') {
  const app = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
  app.expo.extra = { ...(app.expo.extra || {}), eas: { projectId: 'proj-1234' } };
  fs.writeFileSync(appJsonPath, JSON.stringify(app, null, 2));
  process.stderr.write(`Project successfully linked (ID: proj-1234)\n`);
} else if (command === 'build') {
  // An uploaded app may only have app.config.js (then the slug / owner come from the Expo project).
  const app = fs.existsSync(appJsonPath) ? JSON.parse(fs.readFileSync(appJsonPath, 'utf8')) : { expo: {} };
  if (!process.env.EAS_NO_VCS) {
    process.stderr.write('Not a git repository.\n');
    process.exit(1);
  }
  // Like the real tool: a lockfile is required.
  if (!['package-lock.json', 'yarn.lock'].some((f) => fs.existsSync(path.join(process.cwd(), f)))) {
    process.stderr.write('No lockfile found in the project directory.\nA lockfile is required to ensure deterministic dependency installation in EAS.\n');
    process.exit(1);
  }
  process.stderr.write('Compressing project files and uploading to EAS Build\nUploaded to EAS 1.2 MB\n');
  const build = {
    id: buildId(),
    status: 'IN_QUEUE',
    platform: 'ANDROID',
    queuePosition: 3,
    estimatedWaitTimeLeftSeconds: 240,
    buildProfile: args[args.indexOf('--profile') + 1],
    app: { slug: app.expo.slug, ownerAccount: { name: app.expo.owner } },
  };
  process.stdout.write(JSON.stringify([build], null, 2));
} else {
  process.stderr.write(`Unknown command ${command}\n`);
  process.exit(1);
}
