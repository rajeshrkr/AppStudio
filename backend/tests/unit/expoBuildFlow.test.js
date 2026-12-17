'use strict';

/**
 * Expo APK build, start to APK link, against stand-ins: the EAS command-line tool (tests/support/fakeEasCli.js),
 * Expo's build API (fakeExpoApi.js) and the Studio database (fakeBuildDb.js). The app is the real CineQuick
 * export from the generator.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

jest.mock('../../src/features/exports/exportService', () => ({ exportProject: jest.fn() }));

const KEY = 'a'.repeat(64);
const TOKEN = 'expo-token-123456789';
process.env.EXPO_TOKEN_ENCRYPTION_KEY = KEY;
process.env.EAS_CLI_PATH = path.join(__dirname, '../support/fakeEasCli.js');
process.env.NPM_CLI_PATH = path.join(__dirname, '../support/fakeNpm.js');
process.env.EXPO_BUILD_SOURCE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-sources-'));
process.env.EXPO_NPM_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-packages-'));

const exportService = require('../../src/features/exports/exportService');
const { setProcedureExecutor } = require('../../src/shared/db/procedureClient');
const { encrypt } = require('../../src/features/expo/expoSettings');
const { startExpoBuild, cancelPreparing } = require('../../src/features/expo/buildRunner');
const { tick } = require('../../src/features/expo/buildMonitor');
const { readBuildLog, mapStatus, queueText } = require('../../src/features/expo/buildProgress');
const { createFakeBuildDb } = require('../support/fakeBuildDb');
const { startFakeExpoApi } = require('../support/fakeExpoApi');
const { cineQuickZip } = require('../support/cineQuickExport');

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
const ADMIN = { userId: 1, role: 'Admin', userName: 'admin' };
const cliCalls = () => (fs.existsSync(cliLog) ? fs.readFileSync(cliLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

beforeAll(async () => {
  api = await startFakeExpoApi();
  process.env.EXPO_API_URL = api.url;
  exportService.exportProject.mockImplementation(cineQuickZip);
}, 60000);
afterAll(() => api.close());
beforeEach(() => {
  db = createFakeBuildDb({ settingsCipher: encrypt(TOKEN) });
  setProcedureExecutor(db.execute);
  process.env.EXPO_BUILD_MEMORY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-memory-')); // each test starts with nothing remembered
  cliLog = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eas-log-')), 'calls.jsonl');
  process.env.FAKE_EAS_LOG = cliLog;
  delete process.env.FAKE_EAS_FAIL;
  delete process.env.FAKE_NPM_FAIL;
  delete process.env.FAKE_EXPO_FAIL;
  process.env.FAKE_NPM_LOG = path.join(path.dirname(cliLog), 'npm.jsonl');
});

const expoRow = (id = 1) => db.expo.get(id);
const steps = () => db.logs.map((l) => `${l.StepCode} ${l.LogLevel}: ${l.Message}`);

test('APK build: export, link, upload, queue, build steps, APK ready', async () => {
  const started = await startExpoBuild({ buildRequestId: 1, environment: 'Testing', user: ADMIN, ctx: {} });
  expect(started).toMatchObject({ attemptId: 1, attemptNumber: 1, status: 'Preparing', profile: 'preview-testing' });
  await until(() => expoRow().EasBuildID);

  // The EAS tool ran in the exported app: no git (EAS_NO_VCS), token only in the environment, owner set, linked.
  const [init, build] = cliCalls();
  expect(init.args).toEqual(['init', '--non-interactive', '--force', '--account', 'acme-mobile']);
  expect(build.args.slice(0, 8)).toEqual(['build', '--platform', 'android', '--profile', 'preview-testing', '--non-interactive', '--no-wait', '--json']);
  expect(build).toMatchObject({ noVcs: '1', ci: '1', hasToken: true, projectRoot: build.cwd });
  expect(build.files).toEqual(expect.arrayContaining(['app.json', 'eas.json', 'package.json', 'package-lock.json', 'screens', 'node_modules']));
  expect(JSON.stringify(cliCalls())).not.toContain(TOKEN);
  await until(() => !fs.existsSync(build.cwd)); // temporary folder removed once the upload is done

  expect(expoRow()).toMatchObject({
    Status: 'Queued',
    EasBuildID: 'bld-0001',
    ProfileName: 'preview-testing',
    ExpoProject: '@acme-mobile/cine-quick',
    QueuePosition: 3,
    Phase: 'Waiting in the Expo build queue (position 3, about 4 min)',
  });
  expect(expoRow().LogsURL).toBe('https://expo.dev/accounts/acme-mobile/projects/cine-quick/builds/bld-0001');

  // Monitor: still queued, then building (steps from the log), then finished.
  api.setBuild('bld-0001', { status: 'IN_QUEUE', queuePosition: 1, waitSeconds: 60 });
  await tick();
  expect(expoRow()).toMatchObject({ Status: 'Queued', QueuePosition: 1, Phase: 'Waiting in the Expo build queue (position 1, about 1 min)' });

  api.setBuild('bld-0001', {
    status: 'IN_PROGRESS',
    logLines: [
      { phase: 'SPIN_UP_BUILDER', msg: 'Starting builder' },
      { phase: 'INSTALL_DEPENDENCIES', msg: 'Running "npm install"' },
      { phase: 'INSTALL_DEPENDENCIES', msg: 'added 812 packages in 41s' },
    ],
  });
  await tick();
  expect(expoRow()).toMatchObject({ Status: 'Building', Phase: 'Installing dependencies (npm install)', QueuePosition: null });
  expect(expoRow().LogTail).toContain('added 812 packages');

  api.setBuild('bld-0001', { logLines: [{ phase: 'RUN_GRADLEW', msg: '> Task :app:assembleRelease' }] });
  await tick();
  expect(expoRow().Phase).toBe('Building the APK (Gradle)');

  api.setBuild('bld-0001', { status: 'FINISHED', artifact: 'https://expo.dev/artifacts/eas/abc.apk' });
  await tick();
  expect(expoRow()).toMatchObject({ Status: 'Completed', Phase: 'APK ready', ArtifactURL: 'https://expo.dev/artifacts/eas/abc.apk' });
  expect(db.attempts.get(1).Status).toBe('Completed');
  expect(db.requests.get(1).BuildStatus).toBe('Completed');
  expect(await tick()).toEqual([]); // nothing left to follow

  expect(steps()).toEqual([
    'EXPORT INFO: Generating the app source (Testing API, profile "preview-testing")',
    'EXPORT SUCCESS: App source ready: cine-quick-1.0.0.zip',
    expect.stringMatching(/^INSTALL (INFO: Installing the app packages|INFO: Using the app packages installed for an earlier build)/),
    expect.stringMatching(/^INSTALL SUCCESS: App packages (installed in \d+ s|ready \(from an earlier build\))/),
    'CHECK INFO: Bundling the app JavaScript for Android, as Expo will (about a minute)',
    expect.stringMatching(/^CHECK SUCCESS: The app bundles \(\d+ s\)/),
    'LINK INFO: Linking to Expo project @acme-mobile/cine-quick',
    'LINK INFO: Project successfully linked (ID: proj-1234)', // eas init's own output, live in View Logs
    'LINK SUCCESS: Linked to Expo project @acme-mobile/cine-quick (proj-1234)',
    'SOURCE INFO: Source of this build saved (Download source on the build monitor)',
    'UPLOAD INFO: Uploading the app to Expo EAS and starting the Android build',
    'UPLOAD INFO: Compressing project files and uploading to EAS Build',
    'UPLOAD INFO: Uploaded to EAS 1.2 MB',
    'UPLOAD SUCCESS: Build bld-0001 queued on Expo EAS',
    'BUILD INFO: Installing dependencies (npm install)',
    'BUILD INFO: Building the APK (Gradle)',
    'EAS SUCCESS: APK ready (Expo build bld-0001)',
  ]);
  // The monitor called Expo with the token, as a bearer header only.
  expect(api.calls.every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true);
}, 60000);

test('a failed build keeps Expo’s reason, the failed step and the last log lines; the request can be built again', async () => {
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow().EasBuildID);
  api.setBuild('bld-0001', {
    status: 'ERRORED',
    error: { errorCode: 'EAS_BUILD_GRADLE', message: 'Gradle build failed with unknown error.', docsUrl: 'https://docs.expo.dev/build-reference/troubleshooting/' },
    logLines: [
      { phase: 'RUN_GRADLEW', msg: 'FAILURE: Build failed with an exception.' },
      { phase: 'RUN_GRADLEW', msg: "Execution failed for task ':app:mergeReleaseResources'." },
      { phase: 'RUN_GRADLEW', marker: 'END_PHASE', result: 'fail' },
    ],
  });
  await tick();
  const row = expoRow();
  expect(row.Status).toBe('Failed');
  expect(row.ErrorMessage).toBe('Gradle build failed with unknown error. Failed step: Building the APK (Gradle). Help: https://docs.expo.dev/build-reference/troubleshooting/');
  expect(row.Phase).toBe('Failed: Building the APK (Gradle)');
  expect(row.LogTail).toContain(':app:mergeReleaseResources');
  expect(db.requests.get(1).BuildStatus).toBe('Failed');
  // Build again: a new attempt.
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow(2)?.EasBuildID);
  expect(db.attempts.get(2).AttemptNumber).toBe(2);
}, 60000);

test('cancel while queued: Expo is asked to cancel, the monitor records it', async () => {
  const { cancelBuild } = require('../../src/features/expo/expoApi');
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow().EasBuildID);
  api.setBuild('bld-0001', { status: 'IN_QUEUE' });
  await cancelBuild(TOKEN, 'bld-0001');
  await tick();
  expect(expoRow()).toMatchObject({ Status: 'Cancelled', Phase: 'Cancelled' });
  expect(db.attempts.get(1).Status).toBe('Failed');
}, 60000);

test('cancel before upload stops the build before anything is sent to Expo', async () => {
  const started = await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  expect(cancelPreparing(started.attemptId)).toBe(true);
  await until(() => expoRow().Status === 'Cancelled');
  expect(cliCalls().filter((c) => c.args[0] === 'build')).toHaveLength(0);
  expect(db.requests.get(1).BuildStatus).toBe('Failed');
}, 60000);

test('a failing EAS step stops with its output, without the token', async () => {
  process.env.FAKE_EAS_FAIL = 'init';
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow().Status === 'Failed');
  expect(expoRow().ErrorMessage).toMatch(/^eas init failed \(exit code 1\)\.\nSomething went wrong in init/);
  expect(`${expoRow().ErrorMessage}${expoRow().LogTail}`).not.toContain(TOKEN);
  expect(expoRow().LogTail).toContain('Token was ***');
  expect(db.requests.get(1).BuildStatus).toBe('Failed');
}, 60000);

test('a build left "Preparing" by a Studio restart is closed after 30 minutes', async () => {
  const { checkBuild } = require('../../src/features/expo/buildMonitor');
  const old = new Date(Date.now() - 31 * 60000).toISOString();
  db.requests.get(1).BuildStatus = 'Building';
  db.attempts.set(9, { AttemptID: 9, BuildRequestID: 1, AttemptNumber: 1, Status: 'Building', StartedDate: old });
  db.expo.set(9, { AttemptID: 9, BuildRequestID: 1, Status: 'Preparing', UpdatedAt: old });
  expect(await checkBuild({ AttemptID: 9, BuildRequestID: 1, Status: 'Preparing', UpdatedAt: old, StartedDate: old }, TOKEN)).toBe('failed');
  expect(db.expo.get(9).ErrorMessage).toMatch(/stopped while preparing/);
});

test('settings missing or wrong environment: refused before anything starts', async () => {
  await expect(startExpoBuild({ buildRequestId: 1, environment: 'Production', user: ADMIN, ctx: {} })).rejects.toThrow(/Development or Testing/);
  db = createFakeBuildDb();
  setProcedureExecutor(db.execute);
  await expect(startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} })).rejects.toThrow(/Expo Settings/);
  expect(db.attempts.size).toBe(0);
});

test('progress helpers', () => {
  expect(mapStatus('IN_QUEUE')).toEqual({ status: 'Queued', terminal: false });
  expect(mapStatus('FINISHED')).toMatchObject({ status: 'Completed', terminal: true, succeeded: true });
  expect(mapStatus('CANCELED')).toMatchObject({ status: 'Cancelled', terminal: true });
  expect(queueText(null, null)).toBe('Waiting in the Expo build queue');
  const log = readBuildLog(['not json', JSON.stringify({ phase: 'PREBUILD', msg: 'x' }), JSON.stringify({ phase: 'SOME_NEW_STEP', msg: 'y' })].join('\n'));
  expect(log).toMatchObject({ phase: 'SOME_NEW_STEP', phaseName: 'Some new step', lines: ['x', 'y'] });
});

test('app packages: installed once per dependency set, then reused; the cache is never deleted with the build folder', async () => {
  const npmCalls = () => (fs.existsSync(process.env.FAKE_NPM_LOG) ? fs.readFileSync(process.env.FAKE_NPM_LOG, 'utf8').trim().split('\n').filter(Boolean) : []);
  process.env.EXPO_NPM_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-packages-'));
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow().EasBuildID);
  expect(npmCalls()).toHaveLength(1);
  expect(JSON.parse(npmCalls()[0]).args).toEqual(['install', '--no-audit', '--no-fund', '--ignore-scripts', '--loglevel=error']);
  // Second build of the same app: no npm install, the cached packages are linked.
  db.requests.get(1).BuildStatus = 'Failed';
  db.attempts.get(1).Status = 'Failed';
  db.expo.get(1).Status = 'Failed';
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow(2)?.EasBuildID);
  expect(npmCalls()).toHaveLength(1);
  expect(steps()).toContain('INSTALL SUCCESS: App packages ready (from an earlier build)');
  const cached = fs.readdirSync(process.env.EXPO_NPM_CACHE_DIR).filter((d) => !d.includes('.tmp-'));
  expect(cached).toHaveLength(1);
  expect(fs.existsSync(path.join(process.env.EXPO_NPM_CACHE_DIR, cached[0], 'node_modules', 'expo-router', 'package.json'))).toBe(true);
}, 60000);

test('without the packages EAS cannot read the app; a failed npm install stops with its message', async () => {
  process.env.EXPO_NPM_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-packages-'));
  process.env.FAKE_NPM_FAIL = '1';
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow().Status === 'Failed');
  expect(expoRow().ErrorMessage).toMatch(/^npm install failed \(exit code 1\)\.\nnpm ERR! code ETARGET/);
  expect(expoRow().Phase).toBe('Installing the app packages');
  expect(cliCalls()).toHaveLength(0); // EAS was not run
}, 60000);

test('a wrong Expo account is refused before anything starts, with the accounts the token can use', async () => {
  db = createFakeBuildDb({ settingsCipher: encrypt(TOKEN), accountName: 'StudioServer' });
  setProcedureExecutor(db.execute);
  await expect(startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} })).rejects.toThrow('The Expo token cannot build for the account "StudioServer". In Admin › Expo Build Settings, enter one of: acme-mobile.');
  expect(db.attempts.size).toBe(0);
  expect(cliCalls()).toHaveLength(0);
});

test('the app check stops a build that would fail Expo\'s JavaScript bundling, before the upload', async () => {
  process.env.FAKE_EXPO_FAIL = '1';
  process.env.EXPO_NPM_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-packages-'));
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow().Status === 'Failed');
  expect(expoRow().Phase).toBe('Checking the app (JavaScript bundle)');
  expect(expoRow().ErrorMessage).toBe('The app does not bundle (the same step as "Bundle JavaScript" on Expo):\nUnable to resolve "@react-navigation/native" from "services/screenHost.js"');
  expect(cliCalls().filter((c) => c.args[0] === 'build')).toHaveLength(0); // nothing uploaded
}, 60000);

test('the exact source sent to Expo is kept per attempt: app + package-lock.json + Expo project link, no node_modules', async () => {
  const JSZip = require('jszip');
  const { readBuildSource } = require('../../src/features/expo/buildSource');
  process.env.EXPO_NPM_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-packages-'));
  const started = await startExpoBuild({ buildRequestId: 1, environment: 'Testing', user: ADMIN, ctx: {} });
  await until(() => expoRow().EasBuildID);
  const zip = await JSZip.loadAsync(await readBuildSource(started.attemptId));
  const names = Object.keys(zip.files);
  const root = names[0].split('/')[0];
  expect(names).toEqual(expect.arrayContaining([`${root}/package.json`, `${root}/package-lock.json`, `${root}/app.json`, `${root}/screens/login.jsx`, `${root}/screens/login.logic.js`]));
  expect(names.some((n) => n.includes('node_modules'))).toBe(false);
  const app = JSON.parse(await zip.file(`${root}/app.json`).async('string')).expo;
  expect(app).toMatchObject({ owner: 'acme-mobile', extra: expect.objectContaining({ eas: { projectId: 'proj-1234' } }) });
  expect(steps()).toContain('SOURCE INFO: Source of this build saved (Download source on the build monitor)');
}, 60000);

test('eas init that prints nothing is stopped at its limit with what to check (packages stay cached for the next try)', async () => {
  process.env.FAKE_EAS_HANG = 'init';
  process.env.EXPO_EAS_INIT_TIMEOUT_SECONDS = '5';
  try {
    await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
    await until(() => expoRow().Status === 'Failed', 30000);
    expect(expoRow().ErrorMessage).toMatch(/^eas init did not answer within 5 seconds and printed nothing\. The Studio server's connection to expo\.dev/);
    expect(expoRow().ErrorMessage).toContain('press Build APK again (the app packages are already installed)');
    expect(db.requests.get(1).BuildStatus).toBe('Failed');
  } finally {
    delete process.env.FAKE_EAS_HANG;
    delete process.env.EXPO_EAS_INIT_TIMEOUT_SECONDS;
  }
}, 60000);

test('Build APK again skips what an earlier attempt proved: same-source bundle check and the Expo project link', async () => {
  const attemptSteps = (id) => db.logs.filter((l) => l.AttemptID === id).map((l) => `${l.StepCode} ${l.LogLevel}: ${l.Message}`);
  // Attempt 1: checks, links (eas init), then the upload fails.
  process.env.FAKE_EAS_FAIL = 'build';
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow(1)?.Status === 'Failed');
  expect(attemptSteps(1)).toEqual(expect.arrayContaining([expect.stringMatching(/^CHECK SUCCESS: The app bundles \(\d+ s\)$/), 'LINK SUCCESS: Linked to Expo project @acme-mobile/cine-quick (proj-1234)']));
  expect(expoRow(1).ErrorMessage).not.toContain('remembered');

  // Attempt 2: no bundle check, no eas init; straight to the upload, which now works.
  delete process.env.FAKE_EAS_FAIL;
  const before = cliCalls().length;
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow(2)?.EasBuildID || expoRow(2)?.Status === 'Failed');
  expect(expoRow(2).ErrorMessage).toBeUndefined();
  expect(cliCalls().slice(before).map((c) => c.args[0])).toEqual(['build']);
  expect(attemptSteps(2)).toEqual(
    expect.arrayContaining([
      'CHECK SUCCESS: The app bundles (passed for this exact source in an earlier build)',
      'LINK SUCCESS: Linked to Expo project @acme-mobile/cine-quick (proj-1234, from an earlier build)',
    ]),
  );
  expect(attemptSteps(2).some((l) => l.startsWith('CHECK INFO'))).toBe(false);
}, 60000);

test('a remembered link that fails at upload is forgotten: the next try links afresh', async () => {
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow(1)?.EasBuildID);
  db.requests.get(1).BuildStatus = 'Failed'; // e.g. the Expo build failed; build again
  process.env.FAKE_EAS_FAIL = 'build';
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow(2)?.Status === 'Failed');
  expect(expoRow(2).ErrorMessage).toContain('The remembered Expo project link was cleared: Build APK again links the app afresh.');
  delete process.env.FAKE_EAS_FAIL;
  const before = cliCalls().length;
  await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
  await until(() => expoRow(3)?.EasBuildID);
  expect(cliCalls().slice(before).map((c) => c.args[0])).toEqual(['init', 'build']);
}, 60000);

describe('Studio off while Expo builds; Refresh; Cancel on an ended build', () => {
  const express = require('express');
  const request = require('supertest');
  const { errorHandler } = require('../../src/shared/errors/errorHandler');
  const { checkRequestNow } = require('../../src/features/expo/buildMonitor');
  const routesApp = () => {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { ...ADMIN };
      next();
    });
    app.use('/api/expo', require('../../src/features/expo/expoRoutes'));
    app.use(errorHandler);
    return app;
  };
  const queued = async () => {
    await startExpoBuild({ buildRequestId: 1, environment: 'Development', user: ADMIN, ctx: {} });
    await until(() => expoRow().EasBuildID);
  };

  test('the build finished on Expo while no one was checking: Refresh records the APK at once', async () => {
    await queued();
    api.setBuild('bld-0001', { status: 'FINISHED', artifact: 'https://expo.dev/artifacts/eas/late.apk' });
    const res = await request(routesApp()).post('/api/expo/builds/1/check').send({});
    expect(res.status).toBe(200);
    expect(res.body.checked).toEqual(['finished']);
    expect(expoRow()).toMatchObject({ Status: 'Completed', Phase: 'APK ready', ArtifactURL: 'https://expo.dev/artifacts/eas/late.apk' });
    expect(db.requests.get(1).BuildStatus).toBe('Completed');
  }, 60000);

  test('Cancel on a build that already ended: its result is recorded, no 500', async () => {
    await queued();
    api.setBuild('bld-0001', { status: 'FINISHED', artifact: 'https://expo.dev/artifacts/eas/done.apk' });
    const res = await request(routesApp()).post('/api/expo/builds/1/attempts/1/cancel').send({});
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ cancelling: false, alreadyEnded: true, message: 'This build had already ended on Expo; its result is now shown.' });
    expect(expoRow()).toMatchObject({ Status: 'Completed', ArtifactURL: 'https://expo.dev/artifacts/eas/done.apk' });
  }, 60000);

  test('Expo cannot be asked: Refresh shows why, and View Logs gets the reason once (not every round)', async () => {
    await queued();
    api.setBuild('bld-0001', { status: 'IN_QUEUE', queuePosition: 2, error: null, artifact: null, logLines: null });
    api.failStatusChecks(true);
    try {
      const res = await request(routesApp()).post('/api/expo/builds/1/check').send({});
      expect(res.status).toBe(502);
      expect(res.body.error.message).toMatch(/^Could not get the build status from Expo: /);
      await tick();
      await tick();
      expect(db.logs.filter((l) => l.StepCode === 'MONITOR')).toHaveLength(1);
      expect(expoRow().Status).toBe('Queued'); // kept: checked again next round
    } finally {
      api.failStatusChecks(false);
    }
    expect(await checkRequestNow(1)).toEqual(['updated']);
  }, 60000);
});

