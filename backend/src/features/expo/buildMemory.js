'use strict';

/**
 * What earlier builds already proved, so "Build APK again" skips it (a retry goes almost straight to the upload):
 *   - the JavaScript bundle check passed for this exact app source (files, lockfile, profile env);
 *   - the Expo project ID of @account/slug (from an earlier `eas init`), so `eas init` is not run again.
 * Small marker files only, in EXPO_BUILD_MEMORY_DIR (default <temp>/studio-eas-memory). Safe to delete at any time:
 * the next build then checks and links again. A remembered link that fails at upload is forgotten automatically.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const memoryDir = () => process.env.EXPO_BUILD_MEMORY_DIR || path.join(os.tmpdir(), 'studio-eas-memory');
const SKIP = new Set(['node_modules', '.expo', 'dist', 'web-build', '.git']);
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

/** Hash of every app file (path and content, in a fixed order) plus `extra` (profile env ...). */
async function sourceKey(root, extra = '') {
  const hash = crypto.createHash('sha256');
  async function walk(dir, rel) {
    const entries = (await fs.readdir(dir, { withFileTypes: true })).filter((e) => !SKIP.has(e.name)).sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of entries) {
      const relPath = rel ? `${rel}/${e.name}` : e.name;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full, relPath);
      else if (e.isFile()) {
        hash.update(`${relPath}\0`);
        hash.update(await fs.readFile(full));
        hash.update('\0');
      }
    }
  }
  await walk(root, '');
  hash.update(`extra\0${extra}`);
  return hash.digest('hex');
}

const marker = (name) => path.join(memoryDir(), name);
const exists = async (file) => Boolean(await fs.stat(file).catch(() => null));

async function bundlePassed(key) {
  return exists(marker(`bundle-${key}`));
}
async function rememberBundle(key) {
  await fs.mkdir(memoryDir(), { recursive: true });
  await fs.writeFile(marker(`bundle-${key}`), new Date().toISOString());
}

const linkFile = (account, slug) => marker(`link-${sha(`${String(account).toLowerCase()}/${String(slug).toLowerCase()}`).slice(0, 32)}.json`);

/** Expo project ID linked earlier for @account/slug, or null. */
async function rememberedLink(account, slug) {
  try {
    const data = JSON.parse(await fs.readFile(linkFile(account, slug), 'utf8'));
    return typeof data.projectId === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(data.projectId) ? data.projectId : null;
  } catch {
    return null;
  }
}
async function rememberLink(account, slug, projectId) {
  await fs.mkdir(memoryDir(), { recursive: true });
  await fs.writeFile(linkFile(account, slug), JSON.stringify({ account, slug, projectId, at: new Date().toISOString() }));
}
async function forgetLink(account, slug) {
  await fs.rm(linkFile(account, slug), { force: true });
}

module.exports = { sourceKey, bundlePassed, rememberBundle, rememberedLink, rememberLink, forgetLink };
