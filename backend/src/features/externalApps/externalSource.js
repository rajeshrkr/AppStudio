'use strict';

/**
 * Build steps that differ for an external (uploaded) Expo app:
 *   prepareUploadedApp  the stored ZIP of the version -> a folder; the chosen eas.json profile is ready
 *   readAppConfig       the resolved app config (works for app.config.js too), read with Expo's own tool
 *   checkConfig         Android package = the registered one; which Expo project the app is linked to
 * The app's own Expo project and signing key are kept when it is linked (decision of Increment 95).
 */
const fs = require('fs/promises');
const path = require('path');
const { spawn } = require('child_process');
const { executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { readVersionZip } = require('./versionStore');
const { STUDIO_PROFILE } = require('./zipCheck');

const readJson = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const writeJson = (file, data) => fs.writeFile(file, `${JSON.stringify(data, null, 2)}\n`);

/** The version row (access checked in SQL for the user who starts the build). */
function getVersion(versionId, user, ctx) {
  return executeProcedureSingle(
    'MobileCode_ExternalAppVersion_Get_sp',
    [param.int('ExternalAppVersionID', versionId), param.int('UserID', user.userId), param.nvarchar('RoleName', user.role, 50)],
    ctx,
  );
}

/** Makes sure eas.json has the profile to build. The Studio's own APK profile is added when chosen. */
async function ensureProfile(root, profile) {
  const easPath = path.join(root, 'eas.json');
  const eas = await readJson(easPath).catch(() => null);
  if (profile === STUDIO_PROFILE) {
    const next = eas || { cli: { version: '>= 16.0.0', appVersionSource: 'local' } };
    next.build = { ...(next.build || {}), [STUDIO_PROFILE]: { distribution: 'internal', android: { buildType: 'apk' } } };
    await writeJson(easPath, next);
    return { added: true };
  }
  if (!eas || !eas.build || !eas.build[profile]) throw new Error(`eas.json of this version has no "${profile}" build profile. Choose another profile or upload a corrected version.`);
  return { added: false };
}

/**
 * The stored ZIP of the version, unpacked into `dir` (unzip = the runner's safe unzip). Resolves { root, version }.
 */
async function prepareUploadedApp({ versionId, profile, user, ctx, dir, unzip }) {
  const version = await getVersion(versionId, user, ctx);
  if (!version) throw new Error('The app version was not found.');
  if (version.Status !== 'Ready') throw new Error('This version did not pass the upload check.');
  const zip = await readVersionZip(version.FileName, version.Checksum);
  const root = await unzip(zip, dir);
  const profileInfo = await ensureProfile(root, profile);
  return { root, version, profileAdded: profileInfo.added };
}

/** Resolved app config (app.json or app.config.js), with Expo's own reader: `expo config --json --type public`. */
function readAppConfig(root, { timeoutMs = 120000 } = {}) {
  const cli = path.join(root, 'node_modules', 'expo', 'bin', 'cli');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, 'config', '--json', '--type', 'public'], {
      cwd: root,
      windowsHide: true,
      env: { ...process.env, CI: '1', EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1', NO_COLOR: '1' },
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err = (err + d).slice(-8000)));
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(`The app config could not be read (${e.message}).`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(Object.assign(new Error(`The app config could not be read:\n${err.split(/\r?\n/).filter(Boolean).slice(-6).join('\n')}`), { output: err }));
      try {
        return resolve(JSON.parse(out.slice(out.indexOf('{'))));
      } catch {
        return reject(new Error('The app config could not be read (Expo printed no JSON).'));
      }
    });
  });
}

/**
 * Checks the resolved config against the registered app and the Expo account the token can use.
 * Returns { slug, owner, projectId, linked }. linked = the app keeps its own Expo project and signing key.
 */
function checkConfig(config, { androidPackage, accounts }) {
  const pkg = config.android && config.android.package;
  if (!pkg) throw new Error('The app config has no android.package.');
  if (pkg !== androidPackage) throw new Error(`The app's android.package is "${pkg}", but it is registered as "${androidPackage}".`);
  if (!config.slug) throw new Error('The app config has no "slug".');
  const projectId = config.extra && config.extra.eas && config.extra.eas.projectId;
  const owner = config.owner || null;
  if (projectId && owner && !accounts.includes(owner)) {
    throw new Error(
      `This app is linked to the Expo project @${owner}/${config.slug}, which the Studio's Expo token cannot use. On expo.dev, add the Studio's robot user to the "${owner}" account (role Developer or above), or remove the link from the app to build it under the Studio account (new signing key).`,
    );
  }
  return { slug: config.slug, owner, projectId: projectId || null, linked: Boolean(projectId) };
}

module.exports = { prepareUploadedApp, readAppConfig, checkConfig, ensureProfile, STUDIO_PROFILE };
