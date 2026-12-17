'use strict';

/**
 * Expo account settings: the access token is encrypted here (AES-256-GCM, key EXPO_TOKEN_ENCRYPTION_KEY) and stored
 * through stored procedures. The token never leaves the Studio server and is never put into an app.
 */
const crypto = require('crypto');
const { executeProcedure, param } = require('../../shared/db/procedureClient');
const { AppError } = require('../../shared/errors/AppError');

function key() {
  const raw = process.env.EXPO_TOKEN_ENCRYPTION_KEY || '';
  if (!/^[a-f0-9]{64}$/i.test(raw)) {
    throw new AppError(
      503,
      'EXPO_ENCRYPTION_NOT_CONFIGURED',
      'Expo credential encryption is not configured on the Studio server. Set EXPO_TOKEN_ENCRYPTION_KEY to a 64-character hexadecimal secret and restart the backend.',
    );
  }
  return Buffer.from(raw, 'hex');
}

function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString('base64');
}

function decrypt(value) {
  const b = Buffer.from(value, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  decipher.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([decipher.update(b.subarray(28)), decipher.final()]).toString('utf8');
}

/** Missing tables / permissions in the Studio database -> a clear message instead of an SQL error. */
function settingsDbError(e) {
  const n = Number(e?.number || e?.originalError?.number);
  if (n === 208 || n === 2812) return new AppError(503, 'EXPO_DATABASE_SETUP_REQUIRED', 'Expo build setup is incomplete in the Studio database. Run SQL scripts 01 and 02 again.');
  if (n === 229) return new AppError(503, 'EXPO_DATABASE_PERMISSION_DENIED', 'The Studio database account cannot read the Expo settings. Ask the database administrator to check permissions.');
  return e;
}

/** { accountName, token } or null when not configured. */
async function readSettings(ctx) {
  let row;
  try {
    const { recordsets } = await executeProcedure('MobileCode_ExpoSettings_Get_sp', [], ctx);
    row = recordsets[0]?.[0];
  } catch (e) {
    throw settingsDbError(e);
  }
  if (!row?.TokenCipher) return null;
  return { accountName: row.AccountName, token: decrypt(row.TokenCipher) };
}

async function saveSettings({ accountName, token, userId }, ctx) {
  try {
    await executeProcedure(
      'MobileCode_ExpoSettings_Save_sp',
      [param.nvarchar('AccountName', accountName, 100), param.nvarchar('TokenCipher', encrypt(token), -1), param.int('ChangedBy', userId)],
      ctx,
    );
  } catch (e) {
    throw settingsDbError(e);
  }
}

module.exports = { readSettings, saveSettings, encrypt, decrypt };
