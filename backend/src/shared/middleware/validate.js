'use strict';

const { AppError } = require('../errors/AppError');

/**
 * Validates and normalizes req.params / req.query / req.body with zod schemas.
 * Validated values are placed on req.valid = { params, query, body }.
 */
function validate(schemas) {
  return (req, res, next) => {
    const valid = {};
    const details = [];

    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (result.success) {
        valid[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({ field: issue.path.join('.') || part, message: issue.message });
        }
      }
    }

    if (details.length > 0) {
      return next(AppError.badRequest('One or more fields are invalid.', details));
    }
    req.valid = valid;
    return next();
  };
}

module.exports = { validate };
