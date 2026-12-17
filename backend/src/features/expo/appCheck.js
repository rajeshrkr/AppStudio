'use strict';

/**
 * Checks the app on the Studio server before it is sent to Expo: runs Expo's own JavaScript bundling for Android
 * (`expo export --platform android`, offline). The same step runs on Expo as "Bundle JavaScript"; a missing package
 * or a broken import fails here in about a minute, with the reason, instead of after the queue and a cloud build.
 * EXPO_SKIP_APP_CHECK=1 turns the check off.
 */
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

/** The lines that say what is wrong ("Unable to resolve ...", "SyntaxError ..."), else the last lines. */
function reasonOf(output) {
  const lines = String(output)
    .split(/\r?\n/)
    .map((l) => l.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '').trimEnd())
    .filter(Boolean);
  const key = lines.filter((l) => /Unable to resolve|SyntaxError|is not exported|Cannot find module|Error:/.test(l)).slice(0, 6);
  return (key.length ? key : lines.slice(-8)).join('\n');
}

/**
 * Resolves { skipped, seconds }; rejects with the reason (err.output = last lines) when the app does not bundle.
 * appEnv: EXPO_PUBLIC_APP_ENV of the build profile (development / testing).
 */
async function checkAppBundles(root, { appEnv, timeoutMs = 600000 } = {}) {
  if (process.env.EXPO_SKIP_APP_CHECK === '1') return { skipped: true, seconds: 0 };
  const cli = path.join(root, 'node_modules', 'expo', 'bin', 'cli');
  if (!(await fs.stat(cli).catch(() => null))) throw new Error('The app packages have no Expo command-line tool (node_modules/expo/bin/cli).');
  const out = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-eas-check-'));
  const start = Date.now();
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [cli, 'export', '--platform', 'android', '--output-dir', out], {
        cwd: root,
        windowsHide: true,
        env: { ...process.env, CI: '1', EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1', NO_COLOR: '1', ...(appEnv ? { EXPO_PUBLIC_APP_ENV: appEnv } : {}) },
      });
      let output = '';
      const keep = (d) => {
        output = (output + d.toString()).slice(-40000);
      };
      child.stdout.on('data', keep);
      child.stderr.on('data', keep);
      const timer = setTimeout(() => child.kill(), timeoutMs);
      child.on('error', (e) => {
        clearTimeout(timer);
        reject(new Error(`The app check could not start (${e.message}).`));
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) return resolve();
        const reason = reasonOf(output);
        const err = new Error(`The app does not bundle (the same step as "Bundle JavaScript" on Expo):\n${reason}`);
        err.output = output.split(/\r?\n/).filter(Boolean).slice(-40).join('\n');
        return reject(err);
      });
    });
  } finally {
    await fs.rm(out, { recursive: true, force: true }).catch(() => undefined);
  }
  return { skipped: false, seconds: Math.round((Date.now() - start) / 1000) };
}

module.exports = { checkAppBundles, reasonOf };
