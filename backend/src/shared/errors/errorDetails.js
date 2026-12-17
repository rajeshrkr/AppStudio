'use strict';

/**
 * Clear error messages for every screen, with technical details for administrators only.
 *
 * - explainError(err, context) turns any failure (SQL Server, the company Generic API, a network or code error) into an
 *   AppError whose message tells the user what went wrong and what to do, and attaches `technical` (procedure, table,
 *   column, constraint, SQL error number / state / line and the original message) for the Admin view and the monitor.
 * - technicalFor(err) reads the technical block of any error.
 *
 * Never included: parameter values, connection strings, passwords, keys, tokens or stack traces.
 */
const { AppError, ERROR_CODES } = require('./AppError');

const SECRET_PATTERN = /((?:password|pwd|secret|token|api[-_ ]?key|authorization|bearer)\s*[=:]\s*)("[^"]*"|'[^']*'|[^;,\s]+)/gi;
const SECRET_TEST = new RegExp(SECRET_PATTERN.source, 'i');
const redact = (text, max = 1000) => String(text ?? '').replace(SECRET_PATTERN, '$1***').slice(0, max);

/** Messages SQL Server writes for common failures -> the object names they mention. */
function objectsFromMessage(message) {
  const m = String(message || '');
  const out = {};
  const pick = (re, key) => {
    const x = re.exec(m);
    if (x && !out[key]) out[key] = x[1];
  };
  pick(/Cannot insert the value NULL into column '([^']+)'/i, 'column');
  pick(/column '([^']+)'/i, 'column');
  pick(/Invalid column name '([^']+)'/i, 'column');
  pick(/table '([^']+)'/i, 'table');
  pick(/object '([^']+)'/i, 'table');
  pick(/Invalid object name '([^']+)'/i, 'table');
  pick(/Could not find stored procedure '([^']+)'/i, 'procedure');
  pick(/(?:constraint|index) "?'?([A-Za-z0-9_]+)/i, 'constraint');
  pick(/duplicate key value is \(([^)]*)\)/i, 'duplicateValue');
  pick(/Procedure or function '?([^' ]+)'? (?:has too many|expects parameter)/i, 'procedure');
  pick(/parameter '(@[^']+)'/i, 'parameter');
  pick(/database "([^"]+)"/i, 'database');
  return out;
}

/** Technical block (Admin only). `context` may add procedure, source (Studio database / Project database / Generic API). */
function technicalFor(err, context = {}) {
  if (!err) return null;
  if (err.technical) return { ...err.technical, ...Object.fromEntries(Object.entries(context).filter(([, v]) => v != null && v !== '')) };
  const original = err.originalError && err.originalError.info ? err.originalError.info : null;
  const number = Number.isInteger(err.number) ? err.number : original && Number.isInteger(original.number) ? original.number : null;
  const message = err.message || (original && original.message) || '';
  const t = {
    source: context.source || err.technicalSource || (number != null ? 'Database' : 'Server'),
    procedure: context.procedure || err.procedureName || err.procName || (original && original.procName) || null,
    sqlNumber: number,
    sqlState: Number.isInteger(err.state) ? err.state : original && Number.isInteger(original.state) ? original.state : null,
    sqlSeverity: Number.isInteger(err.class) ? err.class : original && Number.isInteger(original.class) ? original.class : null,
    sqlLine: Number.isInteger(err.lineNumber) ? err.lineNumber : original && Number.isInteger(original.lineNumber) ? original.lineNumber : null,
    driverCode: typeof err.code === 'string' && !/^[A-Z_]+_ERROR$/.test(err.code) ? err.code : null,
    exceptionType: err.name || null,
    originalMessage: redact(message),
    ...objectsFromMessage(message),
  };
  for (const [k, v] of Object.entries(context)) if (v != null && v !== '' && t[k] == null) t[k] = v;
  return Object.fromEntries(Object.entries(t).filter(([, v]) => v != null && v !== ''));
}

const withTechnical = (appError, err, context) => {
  appError.technical = technicalFor(err, context);
  return appError;
};

// A message written for users by a procedure THROW is shown as is unless it mentions internal names.
const INTERNAL_NAMES = /(MobileCode_|\b(?:dbo|sys)\.|\[dbo\]|connection string|password|token|stack trace)/i;
// SQL statements are recognised in upper case only, so "can update the status" stays readable.
const SQL_TEXT = /\b(?:EXEC|SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\s+(?:INTO\s+|FROM\s+)?[[@#A-Za-z_]/;
const looksInternal = (text) => INTERNAL_NAMES.test(text) || SQL_TEXT.test(text);
const STUDIO_THROW_CODES = {
  50400: { status: 400, code: ERROR_CODES.VALIDATION_ERROR },
  50404: { status: 404, code: ERROR_CODES.NOT_FOUND },
  50409: { status: 409, code: ERROR_CODES.CONFLICT },
  50403: { status: 403, code: ERROR_CODES.FORBIDDEN },
  50414: { status: 409, code: ERROR_CODES.CONFLICT },
};

/** Status for a THROW number without a fixed meaning, from the words of its message. */
function statusFromWords(message) {
  const m = String(message || '').toLowerCase();
  if (/not found|does not exist|no longer exists/.test(m)) return { status: 404, code: ERROR_CODES.NOT_FOUND };
  if (/only |not allowed|not assigned|access denied|permission|not permitted|forbidden/.test(m)) return { status: 403, code: ERROR_CODES.FORBIDDEN };
  if (/another user|already|changed by|reload|in use|duplicate|conflict/.test(m)) return { status: 409, code: ERROR_CODES.CONFLICT };
  return { status: 400, code: ERROR_CODES.VALIDATION_ERROR };
}

const SQL_MESSAGES = {
  515: [400, 'REQUIRED_VALUE_MISSING', 'A required value was not provided. Fill in all required fields and try again.'],
  8152: [400, 'VALUE_TOO_LONG', 'One of the entered values is longer than allowed. Shorten it and try again.'],
  2628: [400, 'VALUE_TOO_LONG', 'One of the entered values is longer than allowed. Shorten it and try again.'],
  245: [400, 'VALUE_WRONG_TYPE', 'One of the entered values has the wrong format (for example text where a number is expected).'],
  8114: [400, 'VALUE_WRONG_TYPE', 'One of the entered values has the wrong format (for example text where a number or date is expected).'],
  8115: [400, 'VALUE_OUT_OF_RANGE', 'One of the entered numbers is too large.'],
  241: [400, 'VALUE_WRONG_TYPE', 'One of the entered dates or times is not valid.'],
  242: [400, 'VALUE_OUT_OF_RANGE', 'One of the entered dates is out of range.'],
  8134: [400, 'DIVIDE_BY_ZERO', 'A calculation divided by zero. Check the entered quantities and amounts.'],
  1205: [409, 'RECORD_BUSY', 'The record was being changed by someone else at the same moment. Please try again.'],
  2812: [500, 'DATABASE_OBJECT_MISSING', 'This feature needs a database update that has not been installed. Ask the administrator to run the latest database scripts.'],
  208: [500, 'DATABASE_OBJECT_MISSING', 'This feature needs a database update that has not been installed. Ask the administrator to run the latest database scripts.'],
  207: [500, 'DATABASE_OUT_OF_DATE', 'The database is not up to date for this feature. Ask the administrator to run the latest database scripts.'],
  201: [500, 'DATABASE_OUT_OF_DATE', 'The database is not up to date for this feature. Ask the administrator to run the latest database scripts.'],
  8144: [500, 'DATABASE_OUT_OF_DATE', 'The database is not up to date for this feature. Ask the administrator to run the latest database scripts.'],
  229: [500, 'DATABASE_PERMISSION', 'The server\'s database account is not allowed to do this. Ask the administrator to grant the permission.'],
  230: [500, 'DATABASE_PERMISSION', 'The server\'s database account is not allowed to do this. Ask the administrator to grant the permission.'],
  262: [500, 'DATABASE_PERMISSION', 'The server\'s database account is not allowed to do this. Ask the administrator to grant the permission.'],
  297: [500, 'DATABASE_PERMISSION', 'The server\'s database account is not allowed to do this. Ask the administrator to grant the permission.'],
  1105: [503, 'DATABASE_FULL', 'The database is out of storage space. Ask the administrator to free space.'],
  9002: [503, 'DATABASE_FULL', 'The database is out of storage space. Ask the administrator to free space.'],
  4060: [503, 'DATABASE_UNAVAILABLE', 'The database could not be opened. Ask the administrator to check the database name and login.'],
  18456: [503, 'DATABASE_LOGIN_FAILED', 'The server could not sign in to the database. Ask the administrator to check the saved login.'],
  266: [500, 'DATABASE_TRANSACTION', 'The database operation left an open transaction and was rolled back. Ask the administrator to check the procedure.'],
  3930: [500, 'DATABASE_TRANSACTION', 'The database operation could not be completed and was rolled back. Please try again.'],
};
const CONNECTION_CODES = new Set(['ESOCKET', 'ECONNCLOSED', 'ENOTOPEN', 'EINSTLOOKUP', 'ECONNRESET', 'ECONNREFUSED']);
const TIMEOUT_CODES = new Set(['ETIMEOUT', 'ETIMEDOUT']);

/**
 * Any error -> AppError with a clear message and `technical`.
 * context: { source, procedure, userThrow: 'studio' | 'project' } ('project' = a business procedure of the app's own
 * database: its THROW text is written for the app's users and is shown unchanged).
 */
function explainError(err, context = {}) {
  if (!err) return err;
  if (err instanceof AppError) {
    if (!err.technical && (context.procedure || context.source)) err.technical = technicalFor({ name: err.name, message: err.message, code: err.code }, context);
    return err;
  }
  const t = technicalFor(err, context);
  const make = (status, code, message) => Object.assign(new AppError(status, code, message), { technical: t });

  // mssql reports the LAST message of a batch; a THROW or constraint error before "statement terminated" sits in precedingErrors.
  const earlier = Array.isArray(err.precedingErrors)
    ? err.precedingErrors.find((e) => e && (Number(e.number) >= 50000 || [547, 2601, 2627, 515, 8152, 2628].includes(e.number)))
    : null;
  if (earlier && !(Number(err.number) >= 50000)) return explainError(Object.assign(earlier, { procName: earlier.procName || err.procName, procedureName: err.procedureName }), context);

  const number = t && t.sqlNumber;
  if (Number(number) >= 50000) {
    const raw = String(err.message || '').trim();
    const fixed = STUDIO_THROW_CODES[number];
    const kind = fixed || statusFromWords(raw);
    const showRaw = raw && (context.userThrow === 'project' ? !SECRET_TEST.test(raw) : !looksInternal(raw));
    return make(kind.status, kind.code, showRaw ? raw.slice(0, 500) : 'The request was rejected by a business rule. Review the entered data and the current record status.');
  }
  if (number === 2601 || number === 2627) return make(409, ERROR_CODES.CONFLICT, 'A record with the same value already exists. Use a different value.');
  if (number === 547) {
    const msg = String(err.message || '');
    if (/DELETE statement conflicted|REFERENCE constraint/i.test(msg)) return make(409, ERROR_CODES.CONFLICT, 'This record is used by other records and cannot be removed. Remove or change those first.');
    if (/CHECK constraint/i.test(msg)) return make(400, ERROR_CODES.VALIDATION_ERROR, 'One of the entered values is not allowed. Check the values and try again.');
    return make(409, ERROR_CODES.CONFLICT, 'A selected related record does not exist any more. Reload the screen and select it again.');
  }
  if (number != null && SQL_MESSAGES[number]) return make(...SQL_MESSAGES[number]);
  if (TIMEOUT_CODES.has(err.code)) return make(504, ERROR_CODES.DATABASE_TIMEOUT, 'The database did not respond in time. Please try again in a moment.');
  if (err.code === 'ELOGIN') return make(503, 'DATABASE_LOGIN_FAILED', 'The server could not sign in to the database. Ask the administrator to check the saved login.');
  if (CONNECTION_CODES.has(err.code) || err.name === 'ConnectionError') return make(503, ERROR_CODES.DATABASE_UNAVAILABLE, 'The database is currently unavailable. Please try again later.');
  if (number != null) return make(500, 'DATABASE_ERROR', 'The database could not complete this request. Give the reference below to the administrator.');
  return make(500, ERROR_CODES.INTERNAL_ERROR, 'The server could not complete this request. Give the reference below to the administrator.');
}

module.exports = { explainError, technicalFor, withTechnical, redact, objectsFromMessage };
