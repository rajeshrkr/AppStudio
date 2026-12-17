'use strict';

require('dotenv').config();

const toBool = (value, fallback) => (value === undefined ? fallback : String(value).toLowerCase() === 'true');
const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
};

const config = {
  env: process.env.NODE_ENV || 'development',
  port: toInt(process.env.PORT, 4000),
  logLevel: process.env.LOG_LEVEL || 'info',
  serveStudio: toBool(process.env.SERVE_STUDIO, false),
  db: {
    server: process.env.DB_SERVER || 'localhost',
    port: toInt(process.env.DB_PORT, 1433),
    database: process.env.DB_NAME || 'MobileCodeStudio',
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    poolMax: toInt(process.env.DB_POOL_MAX, 10),
    requestTimeoutMs: toInt(process.env.DB_REQUEST_TIMEOUT_MS, 30000),
    connectionTimeoutMs: toInt(process.env.DB_CONNECTION_TIMEOUT_MS, 15000),
    encrypt: toBool(process.env.DB_ENCRYPT, true),
    trustServerCertificate: toBool(process.env.DB_TRUST_SERVER_CERTIFICATE, false),
  },
  // All business and mock connections are resolved from encrypted Studio DB records.
  // .env supplies only the bootstrap Studio DB connection.
  gateway: {
    maxRowsPerResultSet: 5000,
    maxTimeoutSeconds: 30,
    publicBaseUrls: {
      development: process.env.GATEWAY_PUBLIC_URL_DEV || '',
      testing: process.env.GATEWAY_PUBLIC_URL_TEST || '',
    },
  },
  /** Browser preview (Phase 4): REST calls are relayed only to these hosts ("host" or "host:port"). */
  preview: {
    allowedHosts: (process.env.PREVIEW_ALLOWED_HOSTS || 'localhost,127.0.0.1')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean),
    timeoutMs: 30000, // NFR-005
    maxResponseBytes: 10 * 1024 * 1024,
    maxUploadBytes: 10 * 1024 * 1024,
  },
  security: {
    corsOrigins: (process.env.CORS_ORIGINS || '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    signInPerMinute: toInt(process.env.RATE_LIMIT_SIGNIN_PER_MINUTE, 10),
    gatewayPerMinute: toInt(process.env.RATE_LIMIT_GATEWAY_PER_MINUTE, 300),
    // Installed apps sending their log (errors that never reached the server), per client IP.
    appLogPerMinute: toInt(process.env.RATE_LIMIT_APP_LOG_PER_MINUTE, 30),
    previewPerMinute: toInt(process.env.RATE_LIMIT_PREVIEW_PER_MINUTE, 300),
  },
  auth: {
    jwtSecret: process.env.JWT_SECRET || '',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  },
};

const MIN_SECRET_LENGTH = 32;

function assertRuntimeConfig() {
  if (!config.auth.jwtSecret || config.auth.jwtSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET must be set and at least ${MIN_SECRET_LENGTH} characters long.`);
  }
}

module.exports = { config, assertRuntimeConfig };
