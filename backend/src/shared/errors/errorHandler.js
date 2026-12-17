'use strict';

const { AppError, ERROR_CODES } = require('./AppError');
const { mapSqlError } = require('./sqlErrorMapper');
const { logger } = require('../logging/logger');
const { appendError } = require('../logging/errorDiagnostics');

/** Handles unknown API routes. */
function notFoundHandler(req, res, next) {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} was not found.`));
}

const isAdmin = (req) => Boolean(req.user && req.user.role === 'Admin');

/**
 * Central Express error middleware (Rule 06).
 * Response shape: { error: { code, message, correlationId, details?, technical? } }
 * Every user gets a clear message; `technical` (procedure, table, column, SQL error number and original message) is
 * added for Admin only. Stack traces, parameter values and credentials are never returned.
 */
// Express recognises error middleware by its four parameters, so `next` must stay.
function errorHandler(err, req, res, next) {
  const correlationId = req.correlationId;

  if (err && err.type === 'entity.parse.failed') {
    err = AppError.badRequest('Request body is not valid JSON.');
  } else if (err && err.type === 'entity.too.large') {
    err = new AppError(413, ERROR_CODES.VALIDATION_ERROR, 'Request body is too large.');
  }

  const mapped = mapSqlError(err) || new AppError(500, ERROR_CODES.INTERNAL_ERROR, 'The server could not complete this request.');
  const statusCode = mapped.statusCode || 500;
  const technical = mapped.technical || null;

  const logPayload = {
    correlationId,
    module: 'http',
    action: 'error',
    method: req.method,
    path: req.originalUrl,
    statusCode,
    errorCode: mapped.code,
    sqlNumber: err && err.number,
    procedure: technical && technical.procedure,
    errorMessage: technical ? technical.originalMessage : err && err.message,
  };
  if (statusCode >= 500) {
    logger.error({ ...logPayload, stack: err && err.stack }, 'Request failed');
    appendError({ err, correlationId, method: req.method, path: req.originalUrl, statusCode, code: mapped.code, technical });
  } else {
    logger.warn(logPayload, 'Request rejected');
  }

  const body = { error: { code: mapped.code, message: mapped.message, correlationId } };
  if (mapped.details) body.error.details = mapped.details;
  if (technical && isAdmin(req)) body.error.technical = technical;

  res.locals.monitorErrorCode = body.error.code;
  res.locals.monitorErrorMessage = body.error.message;
  res.locals.monitorTechnical = technical;
  res.status(statusCode).json(body);
}

module.exports = { errorHandler, notFoundHandler };
