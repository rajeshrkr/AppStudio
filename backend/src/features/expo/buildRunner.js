'use strict';

/**
 * Starts an Android APK build on Expo EAS for an approved build request. Steps (each one written to View Logs):
 *   1. EXPORT  generate the app (same as the Build ZIP) into a temporary folder
 *      INSTALL install its packages (cached): EAS loads app.json's plugins (expo-router) to read the app config
 *      CHECK   bundle its JavaScript here first (expo export), so a broken import fails in a minute, not after the queue
 *   2. LINK    link it to the Expo project @<account>/<slug> (created the first time) - `eas init`
 *   3. UPLOAD  send it to EAS without waiting - `eas build --no-wait`; EAS creates the signing key the first time
 * From then on buildMonitor.js follows the build until the APK is ready (also after a Studio restart).
 * "Build APK again" skips what earlier builds proved (buildMemory.js): the bundle check of the same source and the
 * Expo project link of the same @account/slug, so a retry goes almost straight to the upload.
 */
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');
const exportService = require('../exports/exportService');
const { AppError } = require('../../shared/errors/AppError');
const store = require('./buildStore');
const { runEas, parseJsonOutput } = require('./easCli');
const { buildPageUrl, cancelBuild, whoAmI } = require('./expoApi');
const { readSettings } = require('./expoSettings');
const { prepareUploadedApp, readAppConfig, checkConfig } = require('../externalApps/externalSource');
const { installPackages } = require('./npmInstall');
const { checkAppBundles } = require('./appCheck');
const { saveBuildSource } = require('./buildSource');
const { mapStatus, queueText } = require('./buildProgress');
const memory = require('./buildMemory');

/** Which API the APK talks to (eas.json build profiles written by the generator). */
const PROFILES = { Development: 'preview', Testing: 'preview-testing' };

/** Attempts still preparing in this process: attemptId -> { cancelled } (Cancel stops them before the upload). */
const preparing = new Map();

async function unzipTo(buffer, dir) {
  const zip = await JSZip.loadAsync(buffer);
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const target = path.resolve(dir, name);
    if (!target.startsWith(dir + path.sep)) throw new Error('The exported ZIP contains an unsafe path.');
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, await entry.async('nodebuffer'));
  }
  // The ZIP has one top folder (the app): build from there.
  if (await fs.stat(path.join(dir, 'package.json')).catch(() => null)) return dir;
  const folders = (await fs.readdir(dir, { withFileTypes: true })).filter((x) => x.isDirectory());
  if (folders.length === 1) return path.join(dir, folders[0].name);
  throw new Error('The exported ZIP has no app folder.');
}

const readJson = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));

/**
 * Adds the project's / external app's build variables to the env of the chosen eas.json profile (EAS passes them to
 * the cloud build, where EXPO_PUBLIC_ values become part of the app's JavaScript). Returns the names added.
 */
async function addBuildVariables(root, profile, { projectId = null, externalAppId = null }, ctx) {
  const { executeProcedure, param } = require('../../shared/db/procedureClient');
  const { decrypt } = require('../apiEndpoints/apiCredentialService');
  const { recordsets } = await executeProcedure(
    'MobileCode_BuildVariable_GetForBuild_sp',
    [param.int('ProjectID', projectId), param.int('ExternalAppID', externalAppId)],
    ctx,
  );
  const rows = recordsets[0] || [];
  if (!rows.length) return [];
  const easPath = path.join(root, 'eas.json');
  const eas = await readJson(easPath);
  if (!eas.build || !eas.build[profile]) throw new Error(`eas.json has no "${profile}" build profile to add the build variables to.`);
  const env = { ...(eas.build[profile].env || {}) };
  for (const r of rows) {
    try {
      env[r.VarName] = decrypt(r.ValueEncrypted);
    } catch {
      throw new Error(`The build variable ${r.VarName} cannot be read (the server's encryption key changed). Enter its value again.`);
    }
  }
  eas.build[profile] = { ...eas.build[profile], env };
  await fs.writeFile(easPath, `${JSON.stringify(eas, null, 2)}\n`);
  // Google Maps (Map component): Android reads the key from the app config, so it goes into app.json here.
  if (env.GOOGLE_MAPS_API_KEY) {
    const appJsonPath = path.join(root, 'app.json');
    const app = await readJson(appJsonPath).catch(() => null);
    if (app) {
      const expo = app.expo || app;
      expo.android = { ...(expo.android || {}), config: { ...((expo.android && expo.android.config) || {}), googleMaps: { apiKey: env.GOOGLE_MAPS_API_KEY } } };
      await fs.writeFile(appJsonPath, `${JSON.stringify(app, null, 2)}\n`);
    }
  }
  return rows.map((r) => r.VarName);
}

/**
 * An app with a Google map (react-native-maps) needs a Maps key in the Android config, or the map stays grey in the
 * APK. Stops the build before upload with what to do. Apps with only app.config.js are not checked (key set there).
 */
async function checkGoogleMapsKey(root) {
  const pkg = await readJson(path.join(root, 'package.json')).catch(() => ({}));
  if (!pkg.dependencies || !pkg.dependencies['react-native-maps']) return;
  const app = await readJson(path.join(root, 'app.json')).catch(() => null);
  if (!app) return;
  const expo = app.expo || app;
  const key = expo.android && expo.android.config && expo.android.config.googleMaps && expo.android.config.googleMaps.apiKey;
  if (!key) {
    throw new Error(
      'This app has a Map, but no Google Maps key. Add the build variable GOOGLE_MAPS_API_KEY (Project › Execution Mode › Build variables, or the external app page) with your Google Maps Android key, then Build APK again. Without it the map is grey in the APK.',
    );
  }
}
const writeJson = (file, data) => fs.writeFile(file, `${JSON.stringify(data, null, 2)}\n`);

/** Checks the exported app and sets the Expo account as its owner. Returns { slug, appJsonPath }. */
async function prepareAppFolder(root, accountName, profile) {
  const pkg = await readJson(path.join(root, 'package.json'));
  if (!pkg.dependencies?.expo) throw new Error('The export is not an Expo app (package.json has no "expo").');
  const appJsonPath = path.join(root, 'app.json');
  const app = await readJson(appJsonPath);
  if (!app.expo?.slug) throw new Error('app.json has no "slug".');
  if (!app.expo?.android?.package) throw new Error('app.json has no Android package name. Set it in Project › Expo / Android settings.');
  const eas = await readJson(path.join(root, 'eas.json')).catch(() => null);
  if (!eas?.build?.[profile]) throw new Error(`eas.json has no "${profile}" build profile.`);
  app.expo.owner = accountName;
  await writeJson(appJsonPath, app);
  return { slug: app.expo.slug, appJsonPath };
}

/**
 * Starts the build; resolves as soon as the attempt exists (the rest runs in the background).
 * Studio project: `environment` picks the profile (Development / Testing API).
 * External app version (Increment 95): the request's eas.json profile is used.
 * @returns { attemptId, attemptNumber, status: 'Preparing', profile }
 */
async function startExpoBuild({ buildRequestId, environment, user, ctx }) {
  if (environment && !PROFILES[environment]) throw AppError.badRequest('Choose the environment: Development or Testing.');
  const settings = await readSettings(ctx);
  if (!settings) throw AppError.badRequest('Set the Expo account and access token in Admin › Expo Settings first.');
  // The token must be able to build for the account (checked before anything starts).
  let me;
  try {
    me = await whoAmI(settings.token);
  } catch (e) {
    throw AppError.badRequest(`Expo did not accept the saved token: ${e.message} Update it in Admin › Expo Build Settings.`);
  }
  if (!me.accounts.includes(settings.accountName)) {
    throw AppError.badRequest(`The Expo token cannot build for the account "${settings.accountName}". In Admin › Expo Build Settings, enter one of: ${me.accounts.join(', ') || '(none)'}.`);
  }
  const row = await store.startAttempt(buildRequestId, user.userId, ctx);
  const external = Boolean(row.ExternalAppVersionID);
  const profile = external ? row.EasProfile : PROFILES[environment || 'Development'];
  await store.createExpoBuild(row.AttemptID, buildRequestId, profile, ctx);
  const job = { cancelled: false };
  preparing.set(row.AttemptID, job);
  runPreparation({ row, buildRequestId, environment: environment || 'Development', profile, external, settings, accounts: me.accounts, user, ctx, job })
    .catch(() => undefined)
    .finally(() => preparing.delete(row.AttemptID));
  return { attemptId: row.AttemptID, attemptNumber: row.AttemptNumber, status: 'Preparing', profile };
}

async function runPreparation({ row, buildRequestId, environment, profile, external, settings, accounts, user, ctx, job }) {
  const attemptId = row.AttemptID;
  const log = (step, level, message) => store.addLog(attemptId, step, level, message, ctx).catch(() => undefined);
  const phase = (text, extra = {}) => store.updateExpoBuild(attemptId, { phase: text, ...extra }, ctx);
  const stopIfCancelled = () => {
    if (job.cancelled) throw Object.assign(new Error('Cancelled before upload.'), { cancelled: true });
  };
  let dir;
  try {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-eas-'));
    // 1. Source: generated from the Studio designs, or the uploaded ZIP of an external app version.
    let root;
    let slug;
    let appJsonPath = null;
    let version = null;
    if (!external) {
      await log('EXPORT', 'INFO', `Generating the app source (${environment} API, profile "${profile}")`);
      // The project's code changes as requested (files changed by hand after download): on top of the generated app.
      const output = await exportService.exportProject(row.ProjectID, user, ctx, null, { codeChanges: { setId: row.CodeChangeSetID || null, mode: 'build' } });
      root = await unzipTo(output.buffer, dir);
      ({ slug, appJsonPath } = await prepareAppFolder(root, settings.accountName, profile));
      const changes = output.codeChanges;
      if (changes) {
        await log('CHANGES', 'INFO', `Code changes ${changes.setId} applied: ${changes.applied.length} file(s), ${changes.packages.length} package change(s)`);
        for (const f of changes.applied) await log('CHANGES', 'INFO', `${f.changeType}: ${f.path}`);
        for (const p of changes.packages) await log('CHANGES', 'INFO', p.from ? `Package changed: ${p.name} ${p.from} -> ${p.to}` : `Package added: ${p.name} ${p.to}`);
      }
      await log('EXPORT', 'SUCCESS', `App source ready: ${output.fileName || slug}${changes ? ' with code changes' : ''}`);
    } else {
      await log('EXPORT', 'INFO', `Unpacking the uploaded app version (profile "${profile}")`);
      const prepared = await prepareUploadedApp({ versionId: row.ExternalAppVersionID, profile, user, ctx, dir, unzip: unzipTo });
      ({ root, version } = prepared);
      if (prepared.profileAdded) await log('EXPORT', 'INFO', `Added the Studio APK profile "${profile}" to eas.json`);
      await log('EXPORT', 'SUCCESS', `App source ready: ${version.AppName} ${version.VersionLabel} (checksum ${String(version.Checksum).slice(0, 12)}…)`);
    }
    stopIfCancelled();

    // Packages: EAS reads the app config with its plugins, which must be installed (never uploaded: Expo installs in the cloud).
    await phase('Installing the app packages');
    const installed = await installPackages(root, { onProgress: (text) => log('INSTALL', 'INFO', text) });
    await log('INSTALL', 'SUCCESS', installed.cached ? 'App packages ready (from an earlier build)' : `App packages installed in ${installed.seconds} s (kept for the next builds)`);
    if (!installed.lockfile) throw new Error('npm did not write package-lock.json; EAS needs it to install the same package versions in the cloud.');
    stopIfCancelled();

    // External app: its resolved config (app.config.js too) must match the registered app.
    let linkInfo = null;
    if (external) {
      await phase('Reading the app config');
      const config = await readAppConfig(root);
      linkInfo = checkConfig(config, { androidPackage: version.AndroidPackage, accounts });
      slug = config.slug;
      appJsonPath = (await fs.stat(path.join(root, 'app.json')).catch(() => null)) ? path.join(root, 'app.json') : null;
      await log('CONFIG', 'SUCCESS', `App config: ${config.name || slug} ${config.version || ''}, Android package ${config.android.package}`);
    }

    // Check: Expo's JavaScript bundling, here (offline), before anything is uploaded.
    await phase('Checking the app (JavaScript bundle)');
    const appEnv = (await readJson(path.join(root, 'eas.json')).catch(() => ({}))).build?.[profile]?.env?.EXPO_PUBLIC_APP_ENV;
    // Same source (files, lockfile, profile env) already bundled in an earlier build: not checked again.
    const checkKey = await memory.sourceKey(root, `${profile}\0${appEnv || ''}`).catch(() => null);
    if (checkKey && (await memory.bundlePassed(checkKey))) {
      await log('CHECK', 'SUCCESS', 'The app bundles (passed for this exact source in an earlier build)');
    } else {
      await log('CHECK', 'INFO', 'Bundling the app JavaScript for Android, as Expo will (about a minute)');
      const checked = await checkAppBundles(root, { appEnv });
      if (checkKey && !checked.skipped) await memory.rememberBundle(checkKey).catch(() => undefined);
      await log('CHECK', 'SUCCESS', checked.skipped ? 'App check skipped (EXPO_SKIP_APP_CHECK=1)' : `The app bundles (${checked.seconds} s)`);
    }

    // 2. Expo project. An external app already linked keeps its project and signing key (installs over the old APK).
    let reusedLink = null; // project ID remembered from an earlier build (forgotten again if the upload fails)
    if (linkInfo && linkInfo.linked) {
      const name = `@${linkInfo.owner || '?'}/${slug}`;
      await phase('Linking the Expo project', { expoProject: linkInfo.owner ? name : slug });
      await log('LINK', 'SUCCESS', `Keeping the app's own Expo project ${linkInfo.owner ? name : slug} (${linkInfo.projectId}) and its signing key`);
    } else {
      if (external && !appJsonPath) {
        throw new Error('This app has app.config.js without an Expo project link. Link it once (run "eas init" in the app and put the projectId in extra.eas), or use app.json, then upload again.');
      }
      if (external) {
        // Not linked yet: built under the Studio account (a new Expo project and signing key).
        const app = await readJson(appJsonPath);
        (app.expo || app).owner = settings.accountName;
        await writeJson(appJsonPath, app);
      }
      await phase('Linking the Expo project', { expoProject: `@${settings.accountName}/${slug}` });
      reusedLink = await memory.rememberedLink(settings.accountName, slug);
    }
    if (reusedLink) {
      // Linked by an earlier build: write the project ID instead of asking Expo again (eas init).
      const app = await readJson(appJsonPath);
      const expo = app.expo || app;
      expo.owner = settings.accountName;
      expo.extra = { ...(expo.extra || {}), eas: { ...((expo.extra && expo.extra.eas) || {}), projectId: reusedLink } };
      await writeJson(appJsonPath, app);
      await log('LINK', 'SUCCESS', `Linked to Expo project @${settings.accountName}/${slug} (${reusedLink}, from an earlier build)`);
    } else if (!(linkInfo && linkInfo.linked)) {
      await log('LINK', 'INFO', `Linking to Expo project @${settings.accountName}/${slug}`);
      // eas init talks to Expo (and checks npm for a newer eas-cli): on a slow connection it can take minutes.
      // Its output goes to View Logs as it comes, so a slow step is visible. Limit: EXPO_EAS_INIT_TIMEOUT_SECONDS (default 300).
      const initSeconds = Math.min(1800, Math.max(5, Number(process.env.EXPO_EAS_INIT_TIMEOUT_SECONDS) || 300));
      await runEas(['init', '--non-interactive', '--force', '--account', settings.accountName], {
        cwd: root,
        token: settings.token,
        timeoutMs: initSeconds * 1000,
        onLine: (line) => log('LINK', 'INFO', line.slice(0, 300)),
      }).catch((e) => {
        if (!/stopped after/.test(e.message) || e.output) throw e;
        throw Object.assign(
          new Error(
            `eas init did not answer within ${initSeconds >= 120 ? `${Math.round(initSeconds / 60)} minutes` : `${initSeconds} seconds`} and printed nothing. The Studio server's connection to expo.dev (or registry.npmjs.org) is very slow or blocked. Check the server's internet / proxy, then press Build APK again (the app packages are already installed). To skip this step, link the app once on a PC with "eas init" and upload it again.`,
          ),
          { output: e.output },
        );
      });
      const linkedJson = await readJson(appJsonPath);
      const linked = (linkedJson.expo || linkedJson).extra?.eas?.projectId;
      if (!linked) throw new Error('eas init did not link the app to an Expo project.');
      await memory.rememberLink(settings.accountName, slug, linked).catch(() => undefined);
      await log('LINK', 'SUCCESS', `Linked to Expo project @${settings.accountName}/${slug} (${linked})`);
    }
    stopIfCancelled();

    // Keep the exact source sent to Expo (Download source on the build monitor). A failure here does not stop the build.
    await saveBuildSource(attemptId, root, path.basename(root))
      .then(() => log('SOURCE', 'INFO', 'Source of this build saved (Download source on the build monitor)'))
      .catch((e) => log('SOURCE', 'WARN', `Source of this build not saved: ${e.message}`));

    // Build variables (Increment 98), e.g. EXPO_PUBLIC_API_AUTH_TOKEN: added after the source was saved, so their
    // values are in neither Download source nor View Logs (names only).
    const added = await addBuildVariables(root, profile, external ? { externalAppId: version.ExternalAppID } : { projectId: row.ProjectID }, ctx);
    if (added.length) await log('VARIABLES', 'INFO', `Build variables added: ${added.join(', ')} (values not shown)`);
    await checkGoogleMapsKey(root);

    // 3. Upload and queue the build (no waiting: the monitor follows it)
    await phase('Uploading the app to Expo');
    await log('UPLOAD', 'INFO', 'Uploading the app to Expo EAS and starting the Android build');
    let lastProgress = '';
    const forgetReused = async (e) => {
      // The remembered project ID may be the cause (project deleted on expo.dev ...): the next try links afresh.
      if (reusedLink) {
        await memory.forgetLink(settings.accountName, slug).catch(() => undefined);
        e.message = `${e.message}\n(The remembered Expo project link was cleared: Build APK again links the app afresh.)`;
      }
      throw e;
    };
    const { stdout } = await runEas(
      ['build', '--platform', 'android', '--profile', profile, '--non-interactive', '--no-wait', '--json', '--message', `Studio build request #${buildRequestId}, attempt ${row.AttemptNumber}`],
      {
        cwd: root,
        token: settings.token,
        timeoutMs: 900000,
        onLine: (line) => {
          // Key progress lines from EAS (upload size, keystore creation) go to View Logs.
          if (/(Compress|Upload|keystore|Keystore|credentials)/.test(line) && line !== lastProgress) {
            lastProgress = line;
            log('UPLOAD', 'INFO', line.slice(0, 300));
          }
        },
      },
    ).catch(forgetReused);
    const data = parseJsonOutput(stdout);
    const build = Array.isArray(data) ? data[0] : data;
    if (!build?.id) throw new Error('EAS did not return a build id.');
    if (job.cancelled) {
      // Cancel pressed during the upload: stop it on Expo too; the monitor records the final state.
      await cancelBuild(settings.token, build.id).catch(() => undefined);
      await store.updateExpoBuild(attemptId, { easBuildId: build.id, easStatus: build.status, phase: 'Cancelling', logsUrl: buildPageUrl(build) }, ctx);
      await log('CANCEL', 'WARN', `Cancel requested during upload; cancelling Expo build ${build.id}`);
      return;
    }
    const state = mapStatus(build.status);
    await store.updateExpoBuild(
      attemptId,
      {
        status: state.terminal ? null : state.status, // a terminal state is handled by the monitor
        easBuildId: build.id,
        easStatus: build.status,
        phase: state.status === 'Queued' ? queueText(build.queuePosition, build.estimatedWaitTimeLeftSeconds) : 'Build started on Expo',
        queuePosition: build.queuePosition,
        waitSeconds: build.estimatedWaitTimeLeftSeconds,
        logsUrl: buildPageUrl(build),
      },
      ctx,
    );
    await log('UPLOAD', 'SUCCESS', `Build ${build.id} queued on Expo EAS`);
  } catch (e) {
    const cancelled = Boolean(e.cancelled);
    const message = cancelled ? 'Cancelled by the Admin before upload.' : String(e.message || 'Expo build could not start.').slice(0, 1800);
    await store.updateExpoBuild(attemptId, { status: cancelled ? 'Cancelled' : 'Failed', phase: cancelled ? 'Cancelled' : null, errorMessage: message, logTail: e.output || null }, ctx).catch(() => undefined);
    await log(cancelled ? 'CANCEL' : 'EAS', cancelled ? 'WARN' : 'ERROR', message);
    await store.finishAttempt(buildRequestId, attemptId, false, message, ctx).catch(() => undefined);
  } finally {
    if (dir) {
      // Remove the link to the cached packages first, so only the link goes - never the cache it points to.
      const links = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of links) await fs.unlink(path.join(dir, entry.name, 'node_modules')).catch(() => undefined);
      await fs.unlink(path.join(dir, 'node_modules')).catch(() => undefined);
      await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

/** Cancel before upload (true when this process was still preparing it). */
function cancelPreparing(attemptId) {
  const job = preparing.get(attemptId);
  if (!job) return false;
  job.cancelled = true;
  return true;
}

const isPreparing = (attemptId) => preparing.has(attemptId);

module.exports = { startExpoBuild, cancelPreparing, isPreparing, prepareAppFolder, PROFILES };
