'use strict';

/**
 * Upload check of an external Expo app (a ZIP the Project Manager uploads). Nothing in the ZIP is run here:
 * it is read as data. Result:
 *   { status: 'Ready' | 'Rejected', problems: [text], removed: [folders], notes: [text], app: {...}, zip: Buffer }
 * `zip` is the cleaned ZIP to keep (node_modules, .git, build output removed), always with one top folder.
 */
const JSZip = require('jszip');

const LIMITS = { zipBytes: 50 * 1024 * 1024, files: 5000, unpackedBytes: 300 * 1024 * 1024 };

/** Folders that are never needed (rebuilt by npm / Expo) and are left out of the stored ZIP. */
const STRIP = ['node_modules', '.git', '.expo', 'dist', 'web-build', 'android/build', 'android/app/build', 'android/.gradle', 'ios/Pods', 'ios/build'];

/** Files that hold credentials: they must not go to Expo inside the code (use Expo environment variables / credentials). */
const SECRET_FILES = [
  { re: /(^|\/)\.env(\.(?!example$|sample$|template$)[^/]+)?$/i, why: 'environment file with values (.env)' },
  { re: /\.(jks|keystore|p12|p8|pfx|pem|key|mobileprovision)$/i, why: 'signing key or certificate' },
  { re: /(^|\/)google-services\.json$/i, why: 'Firebase configuration (google-services.json)' },
  { re: /(^|\/)GoogleService-Info\.plist$/i, why: 'Firebase configuration (GoogleService-Info.plist)' },
  { re: /(^|\/)credentials\.json$/i, why: 'EAS credentials file (credentials.json)' },
  { re: /(^|\/)[^/]*service[-_]?account[^/]*\.json$/i, why: 'service account key' },
];

/** Secrets written in code. (No "password = ..." rule: forms in hand-written apps use that name everywhere.) */
const SECRET_TEXT = [
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, why: 'a private key' },
  { re: /\bAKIA[0-9A-Z]{16}\b/, why: 'an AWS access key' },
  { re: /\b(server|data source)\s*=[^'"`\n]{1,200}?\b(user id|uid|password|pwd)\s*=/i, why: 'a database connection string' },
  { re: /\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@'"`]+:[^/\s@'"`]+@[^\s'"`]+/i, why: 'a URL with a user name and password' },
  { re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, why: 'a signed token (JWT)' },
  { re: /\bsk_live_[A-Za-z0-9]{16,}/, why: 'a live payment key' },
];
const TEXT_FILE = /\.(js|jsx|ts|tsx|mjs|cjs|json|env|xml|properties|gradle|plist|txt|ya?ml)$/i;

const ANDROID_PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

/** Is `name` (posix, relative) inside a stripped folder? Returns that folder or null. */
function strippedFolder(name) {
  for (const s of STRIP) {
    if (name === s || name.startsWith(`${s}/`) || name.includes(`/${s}/`) && s === 'node_modules') return s;
  }
  return null;
}

/** eas.json build profiles: [{ name, apk }] (an APK can be installed directly; an AAB is for Play Store). */
function profilesOf(eas) {
  const build = (eas && eas.build) || {};
  const resolved = (name, seen = new Set()) => {
    if (!build[name] || seen.has(name)) return {};
    seen.add(name);
    const p = build[name];
    const parent = p.extends ? resolved(p.extends, seen) : {};
    return { ...parent, ...p, env: { ...(parent.env || {}), ...(p.env || {}) }, android: { ...(parent.android || {}), ...(p.android || {}) } };
  };
  return Object.keys(build).map((name) => {
    const p = resolved(name);
    const apk = p.android && (p.android.buildType === 'apk' || /assemble/i.test(p.android.gradleCommand || ''));
    return { name, apk: Boolean(apk), env: (p.env && p.env.EXPO_PUBLIC_APP_ENV) || null };
  });
}

/** The Studio's own APK profile, offered for every external app (added to eas.json at build time when chosen). */
const STUDIO_PROFILE = 'studio-apk';

/**
 * @param buffer    the uploaded ZIP
 * @param expected  { androidPackage } of the registered app
 */
async function checkUpload(buffer, { androidPackage }) {
  const problems = [];
  const notes = [];
  const removed = new Set();
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return reject(['The upload is empty.']);
  if (buffer.length > LIMITS.zipBytes) return reject([`The ZIP is larger than ${LIMITS.zipBytes / 1024 / 1024} MB. Leave out node_modules and build output.`]);
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return reject(['The file is not a valid ZIP.']);
  }

  // 1. Paths: nothing outside the folder; find the app's top folder (the one with package.json).
  const entries = [];
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    // JSZip resolves "../" when it reads a ZIP: check the name as written in the file.
    const clean = (entry.unsafeOriginalName || name).replace(/\\/g, '/');
    if (clean.startsWith('/') || /^[A-Za-z]:/.test(clean) || clean.split('/').includes('..')) return reject([`Unsafe path in the ZIP: ${name}`]);
    if (/(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)(\/|$)/.test(clean)) continue;
    entries.push({ name: clean, entry });
  }
  const pkgEntries = entries.filter((e) => /(^|\/)package\.json$/.test(e.name) && !e.name.includes('node_modules/')).sort((a, b) => a.name.split('/').length - b.name.split('/').length);
  if (!pkgEntries.length) return reject(['No package.json found. Zip the app folder (the one with package.json and app.json).']);
  const base = pkgEntries[0].name.replace(/package\.json$/, ''); // '' or 'my-app/'
  const inApp = entries.filter((e) => e.name.startsWith(base)).map((e) => ({ ...e, rel: e.name.slice(base.length) }));

  // 2. Leave out folders that are rebuilt anyway.
  const kept = [];
  let unpacked = 0;
  for (const e of inApp) {
    const s = strippedFolder(e.rel);
    if (s) {
      removed.add(s);
      continue;
    }
    kept.push(e);
    unpacked += e.entry._data && e.entry._data.uncompressedSize ? e.entry._data.uncompressedSize : 0;
  }
  if (kept.length > LIMITS.files) return reject([`The app has ${kept.length} files (limit ${LIMITS.files}) after leaving out ${[...removed].join(', ') || 'nothing'}.`]);
  if (unpacked > LIMITS.unpackedBytes) return reject([`The app unpacks to more than ${LIMITS.unpackedBytes / 1024 / 1024} MB.`]);
  const read = async (rel) => {
    const e = kept.find((x) => x.rel === rel);
    return e ? e.entry.async('string') : null;
  };
  const parse = async (rel) => {
    const text = await read(rel);
    if (text === null) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      problems.push(`${rel} is not valid JSON.`);
      return null;
    }
  };

  // 3. An Expo app.
  const pkg = await parse('package.json');
  if (pkg && !(pkg.dependencies && pkg.dependencies.expo)) problems.push('package.json does not list "expo" in dependencies: only Expo apps can be built here.');
  const appJson = await parse('app.json');
  const dynamicConfig = kept.find((e) => /^app\.config\.(js|ts|mjs|cjs)$/.test(e.rel));
  if (appJson === undefined && !dynamicConfig) problems.push('No app config found (app.json or app.config.js).');
  const expo = appJson ? appJson.expo || appJson : {};
  const app = {
    name: expo.name || (pkg && pkg.name) || null,
    version: expo.version || (pkg && pkg.version) || null,
    owner: expo.owner || null,
    projectId: (expo.extra && expo.extra.eas && expo.extra.eas.projectId) || null,
    androidPackage: (expo.android && expo.android.package) || null,
    dynamicConfig: Boolean(dynamicConfig),
  };
  if (app.androidPackage) {
    if (!ANDROID_PACKAGE.test(app.androidPackage)) problems.push(`android.package "${app.androidPackage}" is not a valid Android package name.`);
    else if (androidPackage && app.androidPackage !== androidPackage) problems.push(`android.package is "${app.androidPackage}", but this app is registered as "${androidPackage}".`);
  } else if (dynamicConfig) {
    notes.push('The app config is app.config.js: its Android package and Expo project are read and checked when the APK is built.');
  } else if (appJson) {
    problems.push('app.json has no android.package.');
  }
  if (app.projectId) notes.push(`Linked to Expo project ${app.owner ? `@${app.owner}/` : ''}${expo.slug || ''} (${app.projectId}): builds keep this project and its signing key.`);

  // 4. Lockfile and package manager.
  const has = (rel) => kept.some((e) => e.rel === rel);
  if (has('pnpm-lock.yaml') || has('bun.lockb') || has('bun.lock')) problems.push('pnpm / bun lockfiles are not supported yet: use npm (package-lock.json) or Yarn (yarn.lock).');
  app.packageManager = has('yarn.lock') ? 'yarn' : 'npm';
  if (has('yarn.lock') && /^__metadata:/m.test((await read('yarn.lock')) || '')) problems.push('yarn.lock is from Yarn 2 or later (Berry), which is not supported yet: use Yarn 1 or npm.');
  if (!has('package-lock.json') && !has('yarn.lock')) notes.push('No lockfile: one is created at the first build (npm).');

  // 5. eas.json build profiles (an APK profile is needed; the Studio adds its own if none).
  const eas = await parse('eas.json');
  app.profiles = [...profilesOf(eas || {}), { name: STUDIO_PROFILE, apk: true, env: null, studio: true }];
  if (!eas) notes.push(`No eas.json: builds use the Studio APK profile "${STUDIO_PROFILE}".`);

  // 6. Secrets: files, then text.
  const secretHits = [];
  for (const e of kept) {
    const f = SECRET_FILES.find((x) => x.re.test(e.rel));
    if (f) secretHits.push(`${e.rel}: ${f.why}`);
  }
  for (const e of kept.filter((x) => TEXT_FILE.test(x.rel))) {
    const size = e.entry._data && e.entry._data.uncompressedSize;
    if (size && size > 1024 * 1024) continue;
    const text = await e.entry.async('string');
    const hit = SECRET_TEXT.find((x) => x.re.test(text));
    if (hit) secretHits.push(`${e.rel}: contains ${hit.why}`);
  }
  if (secretHits.length) {
    problems.push(
      `Secrets must not be in the ZIP (they would be sent to Expo with the code). Remove them and use Expo environment variables / credentials instead:\n${secretHits
        .slice(0, 20)
        .map((h) => `- ${h}`)
        .join('\n')}`,
    );
  }

  if (removed.size) notes.push(`Left out (rebuilt by npm / Expo): ${[...removed].sort().join(', ')}.`);

  // 7. The ZIP to keep: one top folder, cleaned.
  const top = (base.replace(/\/$/, '').split('/').pop() || (pkg && pkg.name) || app.name || 'app').replace(/[^A-Za-z0-9._-]/g, '-');
  const out = new JSZip();
  for (const e of kept) out.file(`${top}/${e.rel}`, await e.entry.async('nodebuffer'));
  const cleaned = await out.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });

  return { status: problems.length ? 'Rejected' : 'Ready', problems, notes, removed: [...removed].sort(), app, zip: cleaned, files: kept.length };

  function reject(list) {
    return { status: 'Rejected', problems: list, notes: [], removed: [], app: {}, zip: null, files: 0 };
  }
}

module.exports = { checkUpload, profilesOf, LIMITS, STUDIO_PROFILE };
