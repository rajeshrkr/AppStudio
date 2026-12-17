'use strict';

/**
 * Rule 08 (OD-07, approved 2026-10-23): centralized security middleware.
 * - helmet: security headers, with a Content-Security-Policy that fits the same-origin Studio build
 * - CORS: only origins listed in CORS_ORIGINS (same-origin requests need no CORS)
 * - rate limits: sign-in and gateway executions
 */
const helmet = require('helmet');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const { config } = require('../config');
const { AppError } = require('../errors/AppError');

function securityHeaders() {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        // react-native-web and Bootstrap inject inline styles in the designer.
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'blob:'],
        'font-src': ["'self'", 'data:'],
        'connect-src': ["'self'"],
        'upgrade-insecure-requests': config.env === 'production' ? [] : null,
      },
    },
    // HSTS only makes sense behind HTTPS (NFR-007); local development runs on http.
    strictTransportSecurity: config.env === 'production',
  });
}

/** CORS allowlist. Requests without an Origin header (native apps, curl, same-origin) are not affected. */
function corsAllowlist() {
  const allowed = new Set(config.security.corsOrigins);
  return cors({
    origin: (origin, callback) => callback(null, !origin || allowed.has(origin)),
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-ID', 'X-App-Session'],
    exposedHeaders: ['X-Correlation-ID', 'X-Content-Checksum', 'Content-Disposition'],
    maxAge: 600,
  });
}

function limiter({ windowMs, limit, message }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => next(AppError.tooManyRequests(message)),
  });
}

/** Sign-in attempts per client IP (brute-force protection). */
const signInLimiter = () =>
  limiter({ windowMs: 60_000, limit: config.security.signInPerMinute, message: 'Too many sign-in attempts. Please wait a minute and try again.' });

/** Gateway executions per client IP. */
const gatewayLimiter = () =>
  limiter({ windowMs: 60_000, limit: config.security.gatewayPerMinute, message: 'Too many data requests. Please wait a moment and try again.' });

/** App log uploads per client IP (an app sends at most one batch at a time, every few seconds at most). */
const appLogLimiter = () =>
  limiter({ windowMs: 60_000, limit: config.security.appLogPerMinute, message: 'Too many log uploads. Please wait a moment.' });

const previewLimiter = () =>
  limiter({ windowMs: 60_000, limit: config.security.previewPerMinute, message: 'Too many preview requests. Please wait a moment and try again.' });

module.exports = { securityHeaders, corsAllowlist, signInLimiter, gatewayLimiter, previewLimiter, appLogLimiter };
