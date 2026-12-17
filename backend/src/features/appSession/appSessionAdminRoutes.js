'use strict';
/**
 * Studio (signed in): /api/projects/:projectId/app-signin
 *   GET  /settings                 login procedure, user ID column, session hours (project members)
 *   PUT  /settings                 Project Manager
 *   GET  /sessions?active=1&search=  Admin / Project Manager: sessions and blocked devices
 *   POST /sessions/:sessionId/sign-out | POST /sign-out-user { userId } | POST /devices/block { deviceId, reason } | POST /devices/unblock { deviceId }
 */
const express = require('express');
const { executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { checkProject } = require('../../shared/security/projectAccess');
const { requireRole } = require('../../shared/security/authenticate');
const { AppError } = require('../../shared/errors/AppError');
const service = require('./appSessionService');

const router = express.Router({ mergeParams: true });
const projectIdOf = (req) => Number(req.params.projectId);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

router.use(async (req, res, next) => {
  try {
    if (!Number.isSafeInteger(projectIdOf(req)) || projectIdOf(req) <= 0) throw AppError.badRequest('Invalid project ID');
    await checkProject(req, projectIdOf(req), req.method === 'GET' ? 'read' : 'manage');
    next();
  } catch (e) {
    next(e);
  }
});

router.get('/settings', async (req, res) => {
  const s = await service.loginSettings(req, projectIdOf(req));
  res.json(s || { enabled: false, operationKey: '', userIdColumn: 'UserID', sessionHours: 8, tokenColumn: '', tokenOperationKey: '', userIdParameter: 'UserID', deviceIdParameter: 'DeviceID' });
});

router.put('/settings', requireRole('Project Manager'), async (req, res) => {
  const b = req.body || {};
  const hours = Number(b.sessionHours);
  if (!Number.isInteger(hours) || hours < 1 || hours > 720) throw AppError.badRequest('Session length must be 1 to 720 hours.');
  if (!/^\d{1,9}:[A-Za-z_][A-Za-z0-9_]{0,127}\.[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(String(b.operationKey || ''))) throw AppError.badRequest('Choose the login procedure.');
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(String(b.userIdColumn || ''))) throw AppError.badRequest('Enter the result column that holds the user ID, e.g. UserID.');
  // Per-user API token (Increment 96) and the names the identity is sent as; all optional.
  const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
  const tokenColumn = text(b.tokenColumn, 128);
  const tokenOperationKey = text(b.tokenOperationKey, 300);
  const userIdParameter = text(b.userIdParameter, 128) || 'UserID';
  const deviceIdParameter = b.deviceIdParameter === undefined ? 'DeviceID' : text(b.deviceIdParameter, 128);
  if (tokenColumn && !NAME.test(tokenColumn)) throw AppError.badRequest('Enter the result column that holds the user\'s API token, e.g. AuthToken.');
  if (tokenOperationKey && !/^\d{1,9}:[A-Za-z_][A-Za-z0-9_]{0,127}\.[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(tokenOperationKey)) throw AppError.badRequest('Choose the token procedure.');
  if (tokenOperationKey && !tokenColumn) throw AppError.badRequest('Enter the token column before choosing a token procedure.');
  if (!NAME.test(userIdParameter) || (deviceIdParameter && !NAME.test(deviceIdParameter))) throw AppError.badRequest('Parameter names may use letters, digits and _ only.');
  if (deviceIdParameter && deviceIdParameter.toLowerCase() === userIdParameter.toLowerCase()) throw AppError.badRequest('The user ID and device ID parameter names must differ.');
  await executeProcedureSingle(
    'MobileCode_ProjectAppLogin_Save_sp',
    [
      param.int('ProjectID', projectIdOf(req)),
      param.bit('IsEnabled', b.enabled !== false),
      param.nvarchar('LoginOperationKey', b.operationKey, 300),
      param.nvarchar('UserIdColumn', b.userIdColumn, 128),
      param.int('SessionHours', hours),
      param.int('UpdatedBy', req.user.userId),
      param.nvarchar('TokenColumn', tokenColumn || null, 128),
      param.nvarchar('TokenOperationKey', tokenOperationKey || null, 300),
      param.nvarchar('UserIdParameter', userIdParameter, 128),
      param.nvarchar('DeviceIdParameter', deviceIdParameter, 128),
    ],
    dbContext(req),
  );
  res.json(await service.loginSettings(req, projectIdOf(req)));
});

const manage = requireRole('Admin', 'Project Manager');

router.get('/sessions', manage, async (req, res) => {
  res.json(await service.listSessions(req, projectIdOf(req), { activeOnly: req.query.active !== '0', search: text(req.query.search, 128) }));
});

const revoke = async (req, extra) =>
  executeProcedureSingle(
    'MobileCode_AppSession_Revoke_sp',
    [param.int('ProjectID', projectIdOf(req)), param.nvarchar('Reason', `Signed out by ${req.user.userName || 'Studio'}`, 200), param.int('RevokedBy', req.user.userId), ...extra],
    dbContext(req),
  );

router.post('/sessions/:sessionId/sign-out', manage, async (req, res) => {
  const id = Number(req.params.sessionId);
  if (!Number.isSafeInteger(id) || id <= 0) throw AppError.badRequest('Invalid session ID');
  const r = await revoke(req, [param.bigInt('SessionID', id)]);
  res.json({ signedOut: (r && r.SignedOut) || 0 });
});

router.post('/sign-out-user', manage, async (req, res) => {
  const userId = text(req.body && req.body.userId, 128);
  if (!userId) throw AppError.badRequest('Choose the user to sign out.');
  const r = await revoke(req, [param.nvarchar('UserID', userId, 128)]);
  res.json({ signedOut: (r && r.SignedOut) || 0 });
});

const device = (unblock) => async (req, res) => {
  const deviceId = text(req.body && req.body.deviceId, 128);
  if (!deviceId) throw AppError.badRequest('Choose the device.');
  await executeProcedureSingle(
    'MobileCode_AppDevice_Block_sp',
    [
      param.int('ProjectID', projectIdOf(req)),
      param.nvarchar('DeviceID', deviceId, 128),
      param.nvarchar('Reason', text(req.body && req.body.reason, 200) || null, 200),
      param.bit('Unblock', unblock),
      param.int('ChangedBy', req.user.userId),
    ],
    dbContext(req),
  );
  res.json({ saved: true });
};
router.post('/devices/block', manage, device(false));
router.post('/devices/unblock', manage, device(true));

module.exports = router;
