'use strict';

const bcrypt = require('bcryptjs');
const { executeProcedureSingle, executeProcedure, param } = require('../../shared/db/procedureClient');
const { AppError } = require('../../shared/errors/AppError');
const { signToken } = require('../../shared/security/authenticate');
const { recordAudit } = require('../audit/auditService');

const INVALID_CREDENTIALS = 'Invalid user name or password.';
// Hash compared when the user does not exist, to keep response timing uniform.
const DUMMY_HASH = bcrypt.hashSync('timing-equalizer-not-a-real-password', 10);

async function login({ userName, password }, ctx) {
  const row = await executeProcedureSingle('MobileCode_User_GetByUserNamesp', [param.nvarchar('UserName', userName, 100)], ctx);

  const passwordOk = await bcrypt.compare(password, row ? row.PasswordHash : DUMMY_HASH);
  if (!row || !passwordOk || !row.IsActive) {
    await recordAudit(
      {
        module: 'Auth',
        action: 'SignIn',
        userName,
        outcome: 'Denied',
        details: { reason: !row ? 'unknown-user' : !row.IsActive ? 'inactive-user' : 'bad-password' },
        clientIp: ctx.clientIp,
      },
      ctx,
    );
    throw AppError.unauthorized(INVALID_CREDENTIALS);
  }

  await executeProcedure('MobileCode_User_UpdateLastLoginsp', [param.int('UserID', row.UserID)], ctx);
  await recordAudit({ module: 'Auth', action: 'SignIn', userName: row.UserName, entityType: 'User', entityId: row.UserID, clientIp: ctx.clientIp }, ctx);

  const user = { userId: row.UserID, userName: row.UserName, displayName: row.DisplayName, role: row.RoleName === 'Administrator' ? 'Admin' : row.RoleName };
  return { token: signToken(user), user };
}

async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

module.exports = { login, hashPassword };
