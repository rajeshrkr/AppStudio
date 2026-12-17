'use strict';

/**
 * External app (Increment 95) APK build against stand-ins (EAS tool, Expo API, npm, Studio database):
 * the uploaded version is unpacked, its own lockfile used, its config checked, its own Expo project kept when linked.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const KEY = 'b'.repeat(64);
const TOKEN = 'expo-token-123456789'; // the token the Expo API stand-in accepts
process.env.EXPO_TOKEN_ENCRYPTION_KEY = KEY;
process.env.EAS_CLI_PATH = path.join(__dirname, '../support/fakeEasCli.js');
process.env.NPM_CLI_PATH = path.join(__dirname, '../support/fakeNpm.js');
process.env.EXPO_BUILD_SOURCE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-sources-'));
process.env.EXPO_NPM_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-packages-'));
process.env.EXTERNAL_APP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'external-apps-'));

const { setProcedureExecutor } = require('../../src/shared/db/procedureClient');
const { encrypt } = require('../../src/features/expo/expoSettings');
const { startExpoBuild } = require('../../src/features/expo/buildRunner');
const { checkUpload } = require('../../src/features/externalApps/zipCheck');
const { saveVersionZip } = require('../../src/features/externalApps/versionStore');
const { createFakeBuildDb } = require('../support/fakeBuildDb');
const { startFakeExpoApi } = require('../support/fakeExpoApi');
const { externalAppZip } = require('../support/externalAppZip');

const PKG = 'com.acme.fieldsales';
const ADMIN = { userId: 1, role: 'Admin', userName: 'admin' };
const until = async (check, ms = 40000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('timed out');
};

let api;
let db;
let cliLog;
let npmLog;
const lines = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const steps = () => db.logs.map((l) => `${l.StepCode} ${l.LogLevel}: ${l.Message}`);

beforeAll(async () => {
  api = await startFakeExpoApi();
  process.env.EXPO_API_URL = api.url;
});
afterAll(() => api.close());
beforeEach(() => {
  db = createFakeBuildDb({ settingsCipher: encrypt(TOKEN) });
  setProcedureExecutor(db.execute);
  process.env.EXPO_BUILD_MEMORY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-memory-')); // each test starts with nothing remembered
  process.env.EXPO_BUILD_SOURCE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-sources-'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-log-'));
  cliLog = path.join(dir, 'calls.jsonl');
  npmLog = path.join(dir, 'npm.jsonl');
  process.env.FAKE_EAS_LOG = cliLog;
  process.env.FAKE_NPM_LOG = npmLog;
  delete process.env.FAKE_EAS_FAIL;
  delete process.env.FAKE_EXPO_FAIL;
});

/** Uploads (checks + stores) a version and adds an approved build request for it. Returns the request id. */
async function versionRequest(zipOptions, profile = 'preview') {
  const checked = await checkUpload(await externalAppZip(zipOptions), { androidPackage: PKG });
  expect(checked.problems).toEqual([]);
  const stored = await saveVersionZip(1, checked.zip);
  return db.addExternalRequest({ AndroidPackage: PKG, FileName: stored.fileName, Checksum: stored.checksum }, profile);
}
const row = (attemptId = 1) => db.expo.get(attemptId);
/** A file of the source sent to Expo (the saved build source: Download source on the build monitor). */
async function sentFile(name, attemptId = 1) {
  const zip = await require('jszip').loadAsync(fs.readFileSync(path.join(process.env.EXPO_BUILD_SOURCE_DIR, `attempt-${attemptId}.zip`)));
  const entry = Object.values(zip.files).find((f) => f.name.endsWith(`/${name}`) && f.name.split('/').length === 2);
  return JSON.parse(await entry.async('string'));
}

test('linked to an account the token can use: keeps the app’s own project (no eas init), own lockfile with npm ci', async () => {
  const id = await versionRequest({
    files: { 'app.json': { expo: { name: 'Field Sales', slug: 'field-sales', version: '1.4.0', owner: 'acme-mobile', android: { package: PKG }, plugins: ['expo-router'], extra: { eas: { projectId: 'proj-own-1' } } } } },
  });
  const started = await startExpoBuild({ buildRequestId: id, user: ADMIN, ctx: {} });
  expect(started.profile).toBe('preview');
  await until(() => row()?.EasBuildID || row()?.Status === 'Failed');
  expect(row().ErrorMessage).toBeUndefined();

  const cli = lines(cliLog);
  expect(cli.map((c) => c.args[0])).toEqual(['build']); // no "eas init": the app's own Expo project and signing key
  expect(cli[0].args.slice(0, 5)).toEqual(['build', '--platform', 'android', '--profile', 'preview']);
  expect(lines(npmLog).map((c) => c.args[0])).toEqual(['ci']);
  const appJson = await sentFile('app.json');
  expect(appJson.expo).toMatchObject({ owner: 'acme-mobile', extra: { eas: { projectId: 'proj-own-1' } } });

  expect(steps()).toEqual(
    expect.arrayContaining([
      'EXPORT INFO: Unpacking the uploaded app version (profile "preview")',
      expect.stringMatching(/^EXPORT SUCCESS: App source ready: Field Sales 1\.4\.0 \(checksum [0-9a-f]{12}…\)$/),
      'INSTALL INFO: Installing the app packages (npm ci) - the first build of this app version takes a few minutes',
      'CONFIG SUCCESS: App config: Field Sales 1.4.0, Android package com.acme.fieldsales',
      "LINK SUCCESS: Keeping the app's own Expo project @acme-mobile/field-sales (proj-own-1) and its signing key",
      'UPLOAD SUCCESS: Build bld-0002 queued on Expo EAS',
    ]),
  );
}, 60000);

test('linked to an account the token cannot use: stops before anything is uploaded, saying what to do', async () => {
  const id = await versionRequest({
    files: { 'app.json': { expo: { name: 'Field Sales', slug: 'field-sales', owner: 'other-company', android: { package: PKG }, extra: { eas: { projectId: 'proj-x' } } } } },
  });
  await startExpoBuild({ buildRequestId: id, user: ADMIN, ctx: {} });
  await until(() => row()?.Status === 'Failed');
  expect(row().ErrorMessage).toContain('linked to the Expo project @other-company/field-sales, which the Studio\'s Expo token cannot use');
  expect(lines(cliLog)).toEqual([]);
  expect(db.requests.get(id).BuildStatus).toBe('Failed');
}, 60000);

test('not linked: built under the Studio account (owner set, eas init), Studio APK profile added to eas.json', async () => {
  const id = await versionRequest({ omit: ['eas.json'] }, 'studio-apk');
  await startExpoBuild({ buildRequestId: id, user: ADMIN, ctx: {} });
  await until(() => row()?.EasBuildID || row()?.Status === 'Failed');
  expect(row().ErrorMessage).toBeUndefined();
  const [init, build] = lines(cliLog);
  expect(init.args).toEqual(['init', '--non-interactive', '--force', '--account', 'acme-mobile']);
  expect(build.args[4]).toBe('studio-apk');
  const eas = await sentFile('eas.json');
  expect(eas.build['studio-apk']).toEqual({ distribution: 'internal', android: { buildType: 'apk' } });
  expect((await sentFile('app.json')).expo).toMatchObject({ owner: 'acme-mobile', extra: { eas: { projectId: 'proj-1234' } } });
  expect(steps()).toEqual(expect.arrayContaining(['EXPORT INFO: Added the Studio APK profile "studio-apk" to eas.json', 'LINK SUCCESS: Linked to Expo project @acme-mobile/field-sales (proj-1234)']));
}, 60000);

test('Yarn 1 app: installed with its own yarn.lock (through npm, no global Yarn), uploaded with yarn.lock', async () => {
  const id = await versionRequest({ omit: ['package-lock.json'], files: { 'yarn.lock': '# yarn lockfile v1\n\nexpo@~54.0.0:\n  version "54.0.1"\n' } });
  await startExpoBuild({ buildRequestId: id, user: ADMIN, ctx: {} });
  await until(() => row()?.EasBuildID || row()?.Status === 'Failed');
  expect(row().ErrorMessage).toBeUndefined();
  expect(lines(npmLog)[0].args.slice(0, 5)).toEqual(['exec', '--yes', '--', 'yarn@1.22.22', 'install']);
  const build = lines(cliLog).find((c) => c.args[0] === 'build');
  expect(build.files).toEqual(expect.arrayContaining(['yarn.lock']));
  expect(build.files).not.toContain('package-lock.json');
}, 60000);

test('a profile missing from eas.json, or app.config.js with another package, fails with a clear message', async () => {
  const id = await versionRequest({}, 'release-apk');
  await startExpoBuild({ buildRequestId: id, user: ADMIN, ctx: {} });
  await until(() => row()?.Status === 'Failed');
  expect(row().ErrorMessage).toContain('eas.json of this version has no "release-apk" build profile');

  db = createFakeBuildDb({ settingsCipher: encrypt(TOKEN) });
  setProcedureExecutor(db.execute);
  const id2 = await versionRequest({
    omit: ['app.json'],
    files: { 'app.config.js': "module.exports = () => ({ name: 'Field Sales', slug: 'field-sales', android: { package: 'com.acme.renamed' } });" },
  });
  await startExpoBuild({ buildRequestId: id2, user: ADMIN, ctx: {} });
  await until(() => row()?.Status === 'Failed');
  expect(row().ErrorMessage).toBe('The app\'s android.package is "com.acme.renamed", but it is registered as "com.acme.fieldsales".');
  expect(lines(cliLog)).toEqual([]);
}, 60000);

test('app.config.js without a link is refused (nowhere to write the new project id)', async () => {
  const id = await versionRequest({
    omit: ['app.json'],
    files: { 'app.config.js': "module.exports = () => ({ name: 'Field Sales', slug: 'field-sales', android: { package: 'com.acme.fieldsales' } });" },
  });
  await startExpoBuild({ buildRequestId: id, user: ADMIN, ctx: {} });
  await until(() => row()?.Status === 'Failed');
  expect(row().ErrorMessage).toMatch(/^This app has app\.config\.js without an Expo project link/);
}, 60000);

test('a stored ZIP changed on the server is refused (checksum)', async () => {
  const id = await versionRequest({});
  const v = [...db.versions.values()][0];
  fs.appendFileSync(path.join(process.env.EXTERNAL_APP_DIR, v.FileName), 'x');
  await startExpoBuild({ buildRequestId: id, user: ADMIN, ctx: {} });
  await until(() => row()?.Status === 'Failed');
  expect(row().ErrorMessage).toContain('checksum differs');
}, 60000);

test('build variables (e.g. EXPO_PUBLIC_API_AUTH_TOKEN) reach the build, but not Download source or View Logs', async () => {
  const TOKEN_VALUE = 'eyJhbGciOiJIUzI1NiJ9.office-api-token.sig';
  const id = await versionRequest({}, 'preview');
  process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY = process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY || 'v'.repeat(40);
  const { encrypt: encryptValue } = require('../../src/features/apiEndpoints/apiCredentialService');
  db.variables.external[1] = [{ VarName: 'EXPO_PUBLIC_API_AUTH_TOKEN', ValueEncrypted: encryptValue(TOKEN_VALUE) }];
  await startExpoBuild({ buildRequestId: id, user: ADMIN, ctx: {} });
  await until(() => row()?.EasBuildID || row()?.Status === 'Failed');
  expect(row().ErrorMessage).toBeUndefined();
  const build = lines(cliLog).find((c) => c.args[0] === 'build');
  expect(build.profileEnv).toEqual({ EXPO_PUBLIC_API_AUTH_TOKEN: TOKEN_VALUE });
  expect(steps()).toContain('VARIABLES INFO: Build variables added: EXPO_PUBLIC_API_AUTH_TOKEN (values not shown)');
  expect(JSON.stringify(db.logs)).not.toContain(TOKEN_VALUE);
  expect(JSON.stringify(await sentFile('eas.json'))).not.toContain(TOKEN_VALUE); // the saved source has no value
}, 60000);

test('an app with a Google map: no GOOGLE_MAPS_API_KEY stops before upload; with it the key reaches the Android config, not the saved source', async () => {
  const MAPS_KEY = 'AIzaSyD-test-maps-key-0123456789abcdef';
  const withMap = {
    files: {
      'package.json': {
        name: 'field-sales',
        version: '1.4.0',
        main: 'expo-router/entry',
        dependencies: { expo: '~54.0.0', 'expo-router': '~6.0.0', react: '19.1.0', 'react-native': '0.81.4', 'react-native-maps': '1.29.11' },
      },
    },
  };
  const first = await versionRequest(withMap, 'preview');
  await startExpoBuild({ buildRequestId: first, user: ADMIN, ctx: {} });
  await until(() => row()?.Status === 'Failed');
  expect(row().ErrorMessage).toMatch(/^This app has a Map, but no Google Maps key\. Add the build variable GOOGLE_MAPS_API_KEY/);
  expect(lines(cliLog).filter((c) => c.args[0] === 'build')).toEqual([]);

  process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY = process.env.RNLCS_DATASOURCE_ENCRYPTION_KEY || 'v'.repeat(40);
  const { encrypt: encryptValue } = require('../../src/features/apiEndpoints/apiCredentialService');
  db.variables.external[1] = [{ VarName: 'GOOGLE_MAPS_API_KEY', ValueEncrypted: encryptValue(MAPS_KEY) }];
  db.requests.get(first).BuildStatus = 'Failed';
  await startExpoBuild({ buildRequestId: first, user: ADMIN, ctx: {} });
  await until(() => row(2)?.EasBuildID || row(2)?.Status === 'Failed');
  expect(row(2).ErrorMessage).toBeUndefined();
  const build = lines(cliLog).find((c) => c.args[0] === 'build');
  expect(build.googleMapsKey).toBe(MAPS_KEY);
  expect(JSON.stringify(db.logs)).not.toContain(MAPS_KEY);
  expect(JSON.stringify(await sentFile('app.json', 2))).not.toContain(MAPS_KEY);
}, 60000);

