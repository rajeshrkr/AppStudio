'use strict';

/** Stable, client-safe error codes (Rule 06). */
const ERROR_CODES = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  GATEWAY_TIMEOUT: 'GATEWAY_TIMEOUT',
  GATEWAY_EXECUTION_FAILED: 'GATEWAY_EXECUTION_FAILED',
  GATEWAY_NOT_CONFIGURED: 'GATEWAY_NOT_CONFIGURED',
  CONFIRMATION_REQUIRED: 'CONFIRMATION_REQUIRED',
  DATABASE_UNAVAILABLE: 'DATABASE_UNAVAILABLE',
  DATABASE_TIMEOUT: 'DATABASE_TIMEOUT',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});

class AppError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  static badRequest(message, details) {
    return new AppError(400, ERROR_CODES.VALIDATION_ERROR, message, details);
  }

  static unauthorized(message = 'Authentication is required.') {
    return new AppError(401, ERROR_CODES.UNAUTHORIZED, message);
  }

  static forbidden(message = 'You do not have permission to perform this action.') {
    return new AppError(403, ERROR_CODES.FORBIDDEN, message);
  }

  static notFound(message = 'The requested resource was not found.') {
    return new AppError(404, ERROR_CODES.NOT_FOUND, message);
  }

  static conflict(message) {
    return new AppError(409, ERROR_CODES.CONFLICT, message);
  }

  static tooManyRequests(message = 'Too many requests. Please wait a moment and try again.') {
    return new AppError(429, ERROR_CODES.RATE_LIMITED, message);
  }
}

module.exports = { AppError, ERROR_CODES };
