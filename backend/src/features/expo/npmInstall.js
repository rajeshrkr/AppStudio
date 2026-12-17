'use strict';

/**
 * Installs the exported app's packages before EAS reads it: `eas init` / `eas build` load app.json's plugins
 * (expo-router, ...), which must be installed. EAS never uploads node_modules (Expo installs again in the cloud),
 * so this is only for reading the app config on the Studio server.
 *
 * The lockfile npm writes (package-lock.json) goes into the app too: EAS requires one, so the cloud build installs
 * exactly the versions installed here (npm ci).
 *
 * The packages are cached by package.json: the first build of a dependency set runs `npm install` (a few minutes),
 * later builds link the cached folder in seconds. Cache folder: EXPO_NPM_CACHE_DIR or <temp>/studio-eas-packages.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const cacheRoot = () => process.env.EXPO_NPM_CACHE_DIR || path.join(os.tmpdir(), 'studio-eas-packages');

/** npm's own script, run with this Node (Windows does not allow starting npm.cmd without a shell). */
async function npmCommand() {
  const candidates = [
    process.env.NPM_CLI_PATH, // tests / a specific npm
    process.env.npm_execpath, // set when the backend is started with "npm run ..."
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), // Windows Node install
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'), // Linux / macOS
  ].filter((p) => p && /\.c?js$/.test(p));
  for (const file of candidates) {
    if (await fs.stat(file).catch(() => null)) return [process.execPath, [file], false];
  }
  return [process.platform === 'win32' ? 'npm.cmd' : 'npm', [], process.platform === 'win32'];
}

function run(args, cwd, timeoutMs) {
  return npmCommand().then(
    ([exe, pre, shell]) =>
      new Promise((resolve, reject) => {
        const child = spawn(exe, [...pre, ...args], { cwd, shell, windowsHide: true, env: { ...process.env, CI: '1', npm_config_update_notifier: 'false' } });
        let output = '';
        const keep = (d) => {
          output = (output + d.toString()).slice(-20000);
        };
        child.stdout.on('data', keep);
        child.stderr.on('data', keep);
        const timer = setTimeout(() => child.kill(), timeoutMs);
        child.on('error', (e) => {
          clearTimeout(timer);
          reject(new Error(`npm could not be started on the Studio server (${e.message}).`));
        });
        child.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0) return resolve(output);
          const lines = output.split(/\r?\n/).filter(Boolean).slice(-15).join('\n');
          const err = new Error(`npm install failed (exit code ${code}).\n${lines}`);
          err.output = lines;
          return reject(err);
        });
      }),
  );
}

/** Same dependencies (and the same own lockfile, if the app has one) -> same cache folder. */
function dependencyKey(pkg, ownLock = null) {
  const deps = { dependencies: pkg.dependencies || {}, devDependencies: pkg.devDependencies || {}, ...(ownLock ? { lock: ownLock.name, text: ownLock.text } : {}) };
  return crypto.createHash('sha256').update(JSON.stringify(deps)).digest('hex').slice(0, 16);
}

/** The app's own lockfile: { name, text, manager } or null (Studio apps have none; uploaded apps may). */
async function ownLockfile(root) {
  for (const [name, manager] of [['package-lock.json', 'npm'], ['yarn.lock', 'yarn']]) {
    const text = await fs.readFile(path.join(root, name), 'utf8').catch(() => null);
    if (text !== null) return { name, text, manager };
  }
  return null;
}

/**
 * Makes <root>/node_modules available (linked from the cache). Resolves { cached: boolean, seconds }.
 * onProgress(text) reports what it does.
 */
async function installPackages(root, { onProgress = () => undefined, timeoutMs = 900000 } = {}) {
  const start = Date.now();
  const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  // An uploaded app's own lockfile is used as it is (npm ci / yarn --frozen-lockfile); otherwise npm creates one.
  const own = await ownLockfile(root);
  const dir = path.join(cacheRoot(), dependencyKey(pkg, own));
  const ready = path.join(dir, '.ready');
  let cached = true;
  if (!(await fs.stat(ready).catch(() => null))) {
    cached = false;
    const how = own ? (own.manager === 'yarn' ? 'yarn install --frozen-lockfile' : 'npm ci') : 'npm install';
    onProgress(`Installing the app packages (${how}) - the first build of this app version takes a few minutes`);
    // Install in a fresh folder, then move it into place: two builds at once never share a half-installed folder.
    const work = `${dir}.tmp-${process.pid}-${Date.now()}`;
    await fs.mkdir(work, { recursive: true });
    if (own) {
      // The app's own package.json and lockfile, unchanged: the lockfile must match them exactly.
      await fs.writeFile(path.join(work, 'package.json'), await fs.readFile(path.join(root, 'package.json')));
      await fs.writeFile(path.join(work, own.name), own.text);
    } else {
      await fs.writeFile(path.join(work, 'package.json'), JSON.stringify({ name: pkg.name || 'app', version: pkg.version || '1.0.0', private: true, dependencies: pkg.dependencies || {}, devDependencies: pkg.devDependencies || {} }, null, 2));
    }
    try {
      if (!own) await run(['install', '--no-audit', '--no-fund', '--ignore-scripts', '--loglevel=error'], work, timeoutMs);
      else if (own.manager === 'npm') await run(['ci', '--no-audit', '--no-fund', '--ignore-scripts', '--loglevel=error'], work, timeoutMs);
      // Yarn 1 through npm (no global Yarn needed on the server).
      else await run(['exec', '--yes', '--', 'yarn@1.22.22', 'install', '--frozen-lockfile', '--ignore-scripts', '--non-interactive', '--no-progress'], work, timeoutMs);
      await fs.writeFile(path.join(work, '.ready'), new Date().toISOString());
      await fs.rename(work, dir).catch(async () => {
        // Another build finished the same set first: use that one.
        await fs.rm(work, { recursive: true, force: true });
      });
    } catch (e) {
      await fs.rm(work, { recursive: true, force: true }).catch(() => undefined);
      throw e;
    }
  } else {
    onProgress('Using the app packages installed for an earlier build');
  }
  // A junction on Windows needs no special rights; a symlink elsewhere.
  await fs.symlink(path.join(dir, 'node_modules'), path.join(root, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  // The app's own lockfile stays as it is; a Studio app gets the one npm wrote.
  const lockfile = own ? true : await copyLockfile(dir, root, pkg);
  return { cached, lockfile, ownLockfile: own ? own.name : null, seconds: Math.round((Date.now() - start) / 1000) };
}

/** package-lock.json from the cache into the app, with the app's own name and version. False when there is none. */
async function copyLockfile(dir, root, pkg) {
  let lock;
  try {
    lock = JSON.parse(await fs.readFile(path.join(dir, 'package-lock.json'), 'utf8'));
  } catch {
    return false;
  }
  lock.name = pkg.name;
  lock.version = pkg.version;
  if (lock.packages && lock.packages['']) Object.assign(lock.packages[''], { name: pkg.name, version: pkg.version });
  await fs.writeFile(path.join(root, 'package-lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
  return true;
}

module.exports = { installPackages, dependencyKey, ownLockfile };
