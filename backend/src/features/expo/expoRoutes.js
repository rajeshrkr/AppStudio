'use strict';

/**
 * /api/expo: Expo settings (Admin), start an APK build (Admin), follow it (Admin / Project Manager), cancel (Admin).
 * The work is in: expoSettings.js, buildRunner.js (export, link, upload), buildMonitor.js (follows the build).
 */
const express = require('express');
const os = require('os');
const { dbContext } = require('../../shared/utils/requestContext');
const { adminOnly } = require('../../shared/security/projectAccess');
const { AppError } = require('../../shared/errors/AppError');
const { readSettings, saveSettings } = require('./expoSettings');
const { runEas } = require('./easCli');
const { cancelBuild, whoAmI } = require('./expoApi');
const { startExpoBuild, cancelPreparing, PROFILES } = require('./buildRunner');
const store = require('./buildStore');
const { readBuildSource, hasBuildSource } = require('./buildSource');

const router = express.Router();
const positiveId = (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw AppError.badRequest('Invalid ID.');
  return n;
};

router.get('/settings', adminOnly, async (req, res) => {
  const s = await readSettings(dbContext(req));
  res.json({ accountName: s?.accountName || '', configured: Boolean(s), environments: Object.keys(PROFILES) });
});

router.put('/settings', adminOnly, async (req, res) => {
  const { accountName, token } = req.body || {};
  if (typeof accountName !== 'string' || !/^[-\w.]{2,100}$/.test(accountName) || typeof token !== 'string' || token.trim().length < 15 || token.length > 4096) {
    throw AppError.badRequest('Enter the Expo account (letters, digits, - _ .) and a valid access token.');
  }
  await saveSettings({ accountName, token: token.trim(), userId: req.user.userId }, dbContext(req));
  res.json({ configured: true, accountName });
});

/**
 * Checks the saved settings with Expo: the token works, it can use the account entered, and the EAS tool runs.
 * Every problem comes back as a clear message (never a bare server error).
 */
router.post('/test', adminOnly, async (req, res) => {
  const s = await readSettings(dbContext(req));
  if (!s) throw AppError.badRequest('Save the Expo account and access token first.');
  let me;
  try {
    me = await whoAmI(s.token);
  } catch (e) {
    throw new AppError(400, 'EXPO_TOKEN_REJECTED', `Expo did not accept the token: ${e.message}`);
  }
  if (!me.accounts.includes(s.accountName)) {
    throw new AppError(
      400,
      'EXPO_ACCOUNT_NOT_ALLOWED',
      `The token belongs to ${me.kind} "${me.who}", which cannot build for the account "${s.accountName}". Enter one of: ${me.accounts.join(', ') || '(none)'}.`,
    );
  }
  try {
    await runEas(['--version'], { cwd: os.tmpdir(), timeoutMs: 60000 });
  } catch (e) {
    throw new AppError(503, 'EAS_CLI_NOT_READY', `The token is fine, but the EAS tool cannot run on the Studio server: ${e.message}`);
  }
  res.json({ connected: true, accountName: s.accountName, expoUser: `${me.who} (${me.kind})`, accounts: me.accounts });
});

/** Expo builds of a build request, newest first (access checked in SQL). */
router.get('/builds/:id', async (req, res) => {
  const items = await store.listExpoBuilds(positiveId(req.params.id), req.user, dbContext(req));
  // HasSource: the exact source this attempt sent to Expo can be downloaded.
  res.json({ items: await Promise.all(items.map(async (x) => ({ ...x, HasSource: await hasBuildSource(x.AttemptID) }))) });
});

/** The exact source an attempt sent to Expo (ZIP: app + package-lock.json + Expo project link). Admin / Project Manager. */
router.post('/builds/:id/attempts/:attemptId/source', async (req, res) => {
  const attemptId = positiveId(req.params.attemptId);
  const attempt = (await store.listExpoBuilds(positiveId(req.params.id), req.user, dbContext(req))).find((x) => x.AttemptID === attemptId);
  if (!attempt) throw AppError.notFound('Build attempt not found.');
  const zip = await readBuildSource(attemptId);
  if (!zip) throw AppError.notFound('The source of this build was not kept (builds before this version, or it was deleted on the server).');
  const name = `${String(attempt.ExpoProject || 'app').replace(/^@[^/]+\//, '').replace(/[^A-Za-z0-9_-]/g, '-')}-request${attempt.BuildRequestID}-attempt${attempt.AttemptNumber}-source.zip`;
  res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}"`, 'Access-Control-Expose-Headers': 'Content-Disposition' });
  res.send(zip);
});

/** Start: body { environment: 'Development' | 'Testing' }. Answers at once; the monitor follows the build. */
router.post('/builds/:id/start', adminOnly, async (req, res) => {
  const result = await startExpoBuild({ buildRequestId: positiveId(req.params.id), environment: req.body?.environment || 'Development', user: { ...req.user }, ctx: dbContext(req) });
  res.status(202).json(result);
});

/** Refresh: ask Expo now for this request's running build (Admin / Project Manager with access). */
router.post('/builds/:id/check', async (req, res) => {
  const id = positiveId(req.params.id);
  await store.listExpoBuilds(id, req.user, dbContext(req)); // access check (SQL)
  const { checkRequestNow } = require('./buildMonitor');
  try {
    res.json({ checked: await checkRequestNow(id) });
  } catch (e) {
    throw new AppError(502, e.code || 'EXPO_STATUS_FAILED', e.message);
  }
});

router.post('/builds/:id/attempts/:attemptId/cancel', adminOnly, async (req, res) => {
  const ctx = dbContext(req);
  const attemptId = positiveId(req.params.attemptId);
  const attempt = (await store.listExpoBuilds(positiveId(req.params.id), req.user, ctx)).find((x) => x.AttemptID === attemptId);
  if (!attempt) throw AppError.notFound('Build attempt not found.');
  if (!['Preparing', 'Queued', 'Building'].includes(attempt.Status)) throw AppError.badRequest(`This build is already ${attempt.Status.toLowerCase()}.`);
  if (cancelPreparing(attemptId) && !attempt.EasBuildID) {
    res.json({ cancelling: true });
    return;
  }
  if (!attempt.EasBuildID) throw AppError.badRequest('This build is not on Expo yet and is not running on this server. Wait a moment and refresh.');
  const s = await readSettings(ctx);
  try {
    await cancelBuild(s.token, attempt.EasBuildID);
  } catch (e) {
    // Expo refuses to cancel a build that already ended (finished / errored): record its real result instead.
    const { checkRequestNow } = require('./buildMonitor');
    const done = await checkRequestNow(attempt.BuildRequestID).catch(() => []);
    if (done.some((r) => r === 'finished' || r === 'failed')) {
      res.json({ cancelling: false, alreadyEnded: true, message: 'This build had already ended on Expo; its result is now shown.' });
      return;
    }
    throw new AppError(502, 'EXPO_CANCEL_FAILED', `Expo did not cancel the build: ${e.message}`);
  }
  await store.updateExpoBuild(attemptId, { phase: 'Cancelling' }, ctx);
  await store.addLog(attemptId, 'CANCEL', 'WARN', `Cancel requested by ${req.user.userName || 'Admin'}`, ctx);
  res.json({ cancelling: true });
});

module.exports = router;
