#!/usr/bin/env node
'use strict';

/**
 * Stand-in for npm (tests only; NPM_CLI_PATH points here): "install" creates the packages EAS needs to read app.json.
 * "ci" (own package-lock.json) and "exec ... yarn install" (own yarn.lock) keep the app's lockfile as it is.
 */
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
if (process.env.FAKE_NPM_LOG) fs.appendFileSync(process.env.FAKE_NPM_LOG, `${JSON.stringify({ args, cwd: process.cwd() })}\n`);
const yarn = args[0] === 'exec' && args.some((a) => /^yarn@/.test(a)) && args.includes('install');
if (!['install', 'ci'].includes(args[0]) && !yarn) process.exit(1);
if (args[0] === 'ci' && !fs.existsSync('package-lock.json')) {
  process.stderr.write('npm ERR! The `npm ci` command can only install with an existing package-lock.json\n');
  process.exit(1);
}
if (yarn && !fs.existsSync('yarn.lock')) process.exit(1);
if (process.env.FAKE_NPM_FAIL) {
  process.stderr.write('npm ERR! code ETARGET\nnpm ERR! notarget No matching version found for expo@~99.0.0.\n');
  process.exit(1);
}
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
Object.keys(pkg.dependencies || {}).forEach((name) => {
  fs.mkdirSync(path.join('node_modules', name), { recursive: true });
  fs.writeFileSync(path.join('node_modules', name, 'package.json'), JSON.stringify({ name, version: pkg.dependencies[name].replace(/^[~^]/, '') }));
});
// npm install writes a lockfile; EAS requires it. npm ci / yarn keep the app's own one.
if (args[0] === 'install') fs.writeFileSync('package-lock.json', JSON.stringify({ name: pkg.name, version: pkg.version, lockfileVersion: 3, packages: { '': { name: pkg.name, version: pkg.version, dependencies: pkg.dependencies } } }, null, 2));
// A stand-in Expo command-line tool for the app check (expo export).
fs.mkdirSync(path.join('node_modules', 'expo', 'bin'), { recursive: true });
fs.writeFileSync(
  path.join('node_modules', 'expo', 'bin', 'cli'),
  `const args = process.argv.slice(2);
if (args[0] === 'config') {
  // expo config --json --type public: the resolved app config (app.config.js receives app.json's config).
  const fs = require('fs');
  const path = require('path');
  const base = fs.existsSync('app.json') ? JSON.parse(fs.readFileSync('app.json', 'utf8')) : {};
  let config = base.expo || base;
  const dynamic = ['app.config.js', 'app.config.cjs'].find((f) => fs.existsSync(f));
  if (dynamic) {
    const mod = require(path.resolve(dynamic));
    config = typeof mod === 'function' ? mod({ config }) : mod.expo || mod;
  }
  console.log(JSON.stringify(config));
  process.exit(0);
}
if (process.env.FAKE_EXPO_FAIL) { console.error('Unable to resolve "@react-navigation/native" from "services/screenHost.js"'); process.exit(1); }\nconsole.log('Android Bundled 100ms entry.js (1390 modules)');\n`,
);
