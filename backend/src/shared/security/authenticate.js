'use strict';

/**
 * INTERIM bearer-token authentication for the Studio POC.
 * The enterprise authentication provider (OIDC/SSO) and Rule 08 middleware choice
 * are open decisions (docs/PROJECT_STATUS.md D-01). This module is the single
 * replacement point when that decision is made.
 */
const jwt = require('jsonwebtoken');
const { config } = require('../config');
const { AppError } = require('../errors/AppError');

function signToken(user) {
  return jwt.sign({ sub: String(user.userId), userName: user.userName, displayName: user.displayName, role: user.role }, config.auth.jwtSecret, {
    expiresIn: config.auth.jwtExpiresIn,
    issuer: 'rnlcs-studio',
  });
}

function authenticate(req, res, next) {
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(AppError.unauthorized());
  }
  try {
    const payload = jwt.verify(token, config.auth.jwtSecret, { issuer: 'rnlcs-studio' });
    req.user = {
      userId: Number(payload.sub),
      userName: payload.userName,
      displayName: payload.displayName,
      role: payload.role === 'Administrator' ? 'Admin' : payload.role,
    };
    return next();
  } catch (err) {
    return next(AppError.unauthorized(err.name === 'TokenExpiredError' ? 'Your session has expired. Please sign in again.' : 'Authentication is required.'));
  }
}

/**
 * Gateway executions (OD-01): a bearer token, when sent, must be valid; without one the caller is
 * the reserved "Anonymous" role and the gateway policy decides whether the operation allows it.
 */
function optionalAuthenticate(req, res, next) {
  if (!req.get('Authorization')) {
    req.user = null;
    return next();
  }
  return authenticate(req, res, next);
}

/** Role guard for Admin, Project Manager and Developer. */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return next(AppError.forbidden());
    return next();
  };
}

module.exports = { authenticate, optionalAuthenticate, requireRole, signToken };
