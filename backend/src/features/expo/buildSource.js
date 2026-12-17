'use strict';

/**
 * Keeps the exact source each APK build sent to Expo (generated app + package-lock.json + the Expo project link),
 * as one ZIP per build attempt, so it can be downloaded later, run locally (npm install, npx expo start) and compared.
 * Folder: EXPO_BUILD_SOURCE_DIR, default backend/data/build-sources. node_modules is never included.
 */
const fs = require('fs/promises');
const path = require('path');
const JSZip = require('jszip');

const sourceDir = () => process.env.EXPO_BUILD_SOURCE_DIR || path.resolve(__dirname, '../../../data/build-sources');
const sourceFile = (attemptId) => path.join(sourceDir(), `attempt-${Number(attemptId)}.zip`);
const SKIP = new Set(['node_modules', '.expo', 'dist']);

async function addFolder(zip, folder, prefix) {
  for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(folder, entry.name);
    const name = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) await addFolder(zip, full, name);
    else if (entry.isFile()) zip.file(name, await fs.readFile(full));
  }
}

/** Saves the app folder (as uploaded) for the attempt. Resolves the file path. */
async function saveBuildSource(attemptId, root, folderName) {
  const zip = new JSZip();
  await addFolder(zip, root, folderName);
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  await fs.mkdir(sourceDir(), { recursive: true });
  const file = sourceFile(attemptId);
  await fs.writeFile(file, buffer);
  return file;
}

/** The saved ZIP of an attempt, or null. */
async function readBuildSource(attemptId) {
  return fs.readFile(sourceFile(attemptId)).catch(() => null);
}

const hasBuildSource = async (attemptId) => Boolean(await fs.stat(sourceFile(attemptId)).catch(() => null));

module.exports = { saveBuildSource, readBuildSource, hasBuildSource, sourceFile };
