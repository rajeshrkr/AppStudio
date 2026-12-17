'use strict';

/**
 * Uploaded versions of external apps: the cleaned ZIP is kept in a server folder (never in the database).
 * Folder: EXTERNAL_APP_DIR, default backend/data/external-apps/<appId>/<sha256>.zip
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');

const rootDir = () => process.env.EXTERNAL_APP_DIR || path.resolve(__dirname, '../../../data/external-apps');
const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

/** Saves the ZIP; resolves { fileName (relative), checksum, size }. */
async function saveVersionZip(appId, buffer) {
  const checksum = sha256(buffer);
  const fileName = `${Number(appId)}/${checksum}.zip`;
  const full = path.join(rootDir(), fileName);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buffer);
  return { fileName, checksum, size: buffer.length };
}

/** Reads a stored ZIP and checks it was not changed since the upload. */
async function readVersionZip(fileName, checksum) {
  const full = path.resolve(rootDir(), fileName);
  if (!full.startsWith(path.resolve(rootDir()) + path.sep)) throw new Error('Invalid stored file name.');
  const buffer = await fs.readFile(full).catch(() => null);
  if (!buffer) throw new Error('The uploaded ZIP of this version is missing on the server. Upload the version again.');
  if (checksum && sha256(buffer) !== String(checksum).trim()) throw new Error('The stored ZIP of this version was changed on the server (checksum differs). Upload the version again.');
  return buffer;
}

module.exports = { saveVersionZip, readVersionZip, sha256 };
