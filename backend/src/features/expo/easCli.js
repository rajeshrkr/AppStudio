'use strict';

// Terminal colour codes (ESC [ ... m) in build output.
const ANSI_COLOUR = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/**
 * Runs the EAS command-line tool on the Studio server.
 * - Uses the eas-cli installed with the backend (npm install); EAS_CLI_PATH can point to another copy.
 * - The Expo token goes in the EXPO_TOKEN environment variable of the child process only.
 * - EAS_NO_VCS=1: the exported app is a plain folder (not a git repository), so EAS uploads the folder as it is.
 */
const path = require('path');
const { spawn } = require('child_process');

function cliCommand() {
  const custom = process.env.EAS_CLI_PATH;
  if (custom) return /\.(c?js)$/.test(custom) ? [process.execPath, [custom]] : [custom, []];
  let pkgPath;
  try {
    pkgPath = require.resolve('eas-cli/package.json');
  } catch {
    return null;
  }
  const pkg = require(pkgPath);
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.eas;
  return [process.execPath, [path.join(path.dirname(pkgPath), bin)]];
}

/** Last lines of the tool's output, without the token, for error messages. */
function tail(text, token, lines = 12) {
  const clean = token ? text.split(token).join('***') : text;
  return clean
    .split(/\r?\n/)
    .map((l) => l.replace(ANSI_COLOUR, '').trimEnd()) // no colour codes
    .filter(Boolean)
    .slice(-lines)
    .join('\n');
}

/**
 * Runs `eas <args>` in `cwd`. Resolves { stdout, stderr }; rejects with a readable message (and .output) on failure.
 * onLine(text) receives each stderr line as it comes (progress such as "Compressing project files").
 */
function runEas(args, { cwd, token, timeoutMs = 600000, onLine } = {}) {
  return new Promise((resolve, reject) => {
    const command = cliCommand();
    if (!command) {
      reject(new Error('The EAS command-line tool is not installed with the Studio backend. Run "npm install" in the backend folder.'));
      return;
    }
    const [exe, pre] = command;
    const child = spawn(exe, [...pre, ...args], {
      cwd,
      // EAS_PROJECT_ROOT: the app folder is the project (not a git repository above it).
      env: { ...process.env, EXPO_TOKEN: token || '', CI: '1', EAS_NO_VCS: '1', EAS_PROJECT_ROOT: path.resolve(cwd || '.'), EAS_BUILD_NO_EXPO_GO_WARNING: 'true', NO_COLOR: '1' },
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let pending = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (d) => {
      stdout = (stdout + d.toString()).slice(-200000);
    });
    child.stderr.on('data', (d) => {
      const text = d.toString();
      stderr = (stderr + text).slice(-60000);
      if (onLine) {
        const parts = (pending + text).split(/\r?\n/);
        pending = parts.pop();
        parts.map((l) => tail(l, token, 1)).filter(Boolean).forEach((l) => onLine(l));
      }
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(e.code === 'ENOENT' ? 'The EAS command-line tool could not be started on the Studio server.' : `EAS could not start: ${e.message}`));
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) return resolve({ stdout, stderr });
      const why = signal ? `stopped after ${Math.round(timeoutMs / 60000)} minutes` : `exit code ${code}`;
      const err = new Error(`eas ${args[0]} failed (${why}).\n${tail(stderr || stdout, token)}`.trim());
      err.output = tail(stderr || stdout, token, 40);
      reject(err);
    });
  });
}

/** JSON printed by `eas ... --json` (an object or an array), even if a line of text comes before it. */
function parseJsonOutput(stdout) {
  const text = String(stdout || '').trim();
  try {
    return JSON.parse(text);
  } catch {
    const start = text.search(/[[{]/);
    if (start < 0) return null;
    try {
      return JSON.parse(text.slice(start));
    } catch {
      return null;
    }
  }
}

module.exports = { runEas, parseJsonOutput, cliCommand, tail };
