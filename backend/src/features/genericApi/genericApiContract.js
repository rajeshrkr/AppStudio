'use strict';
/**
 * Generic API contract (Project > Execution Mode > Generic API): how a stored-procedure call is sent to the company's
 * single generic API, and how its response is turned into the shape the Studio and the generated app already use:
 *   { resultSets: [{ index, columns, rows, rowCount }], outputParameters: {}, returnValue, message }
 * Pure functions, no I/O (tested in tests/unit/genericApiContract.test.js). No secrets are part of the contract.
 */
const { AppError } = require('../../shared/errors/AppError');

const FIELD = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const { genericApiContract: shared } = require('rnlcs-generator');
const HEADER = /^[A-Za-z][A-Za-z0-9-]{0,63}$/;
// Headers the user token may not be sent as (set by the HTTP client or reserved for the project sign-in).
const RESERVED_HEADERS = ['host', 'content-length', 'connection', 'transfer-encoding', 'cookie', 'accept', 'content-type', 'authorization'];

const { DEFAULT_CONTRACT, buildRequest, readPath } = shared;
const PATH = /^\$(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d{1,3}\])*$/;

const text = (v, fallback) => (typeof v === 'string' ? v.trim() : fallback);

/** Checks and completes a contract from the settings form. Throws 400 with a readable message. */
function normalizeContract(input) {
  const c = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const r = c.response && typeof c.response === 'object' ? c.response : {};
  const d = DEFAULT_CONTRACT;
  const out = {
    method: String(c.method || d.method).toUpperCase(),
    procedureField: text(c.procedureField, d.procedureField),
    includeSchema: c.includeSchema === undefined ? d.includeSchema : Boolean(c.includeSchema),
    parametersField: text(c.parametersField, d.parametersField),
    parametersStyle: c.parametersStyle === 'array' ? 'array' : 'object',
    arrayNameField: text(c.arrayNameField, d.arrayNameField),
    arrayValueField: text(c.arrayValueField, d.arrayValueField),
    parameterPrefix: c.parameterPrefix === '@' ? '@' : '',
    extraFields: {},
    userTokenHeader: text(c.userTokenHeader, d.userTokenHeader),
    response: {
      resultSetsPath: text(r.resultSetsPath, d.response.resultSetsPath),
      rowsField: text(r.rowsField, d.response.rowsField),
      returnValuePath: text(r.returnValuePath, d.response.returnValuePath),
      outputParametersPath: text(r.outputParametersPath, d.response.outputParametersPath),
      successPath: text(r.successPath, d.response.successPath),
      successValue: r.successValue === undefined || r.successValue === null ? d.response.successValue : String(r.successValue).slice(0, 40),
      messagePath: text(r.messagePath, d.response.messagePath),
    },
  };
  if (!['POST', 'PUT'].includes(out.method)) throw AppError.badRequest('The Generic API method must be POST or PUT.');
  for (const [name, value] of [
    ['Procedure field', out.procedureField],
    ['Parameters field', out.parametersField],
    ['Parameter name field', out.arrayNameField],
    ['Parameter value field', out.arrayValueField],
  ]) {
    if (!FIELD.test(value)) throw AppError.badRequest(`${name} must be a JSON field name (letters, digits, _).`);
  }
  if (out.procedureField === out.parametersField) throw AppError.badRequest('The procedure and parameters fields must differ.');
  if (out.userTokenHeader && (!HEADER.test(out.userTokenHeader) || RESERVED_HEADERS.includes(out.userTokenHeader.toLowerCase()))) {
    throw AppError.badRequest('User token header must be a header name such as Authtoken (letters, digits, -; not Authorization, Host or Content-Type).');
  }
  if (out.response.rowsField && !FIELD.test(out.response.rowsField)) throw AppError.badRequest('Rows field must be a JSON field name.');
  for (const key of ['resultSetsPath', 'returnValuePath', 'outputParametersPath', 'successPath', 'messagePath']) {
    const value = out.response[key];
    if (value && !PATH.test(value)) throw AppError.badRequest(`${key} must be a path like $.data.items or $.result[0].`);
  }
  const extra = c.extraFields && typeof c.extraFields === 'object' && !Array.isArray(c.extraFields) ? c.extraFields : {};
  const keys = Object.keys(extra);
  if (keys.length > 10) throw AppError.badRequest('At most 10 fixed fields.');
  for (const k of keys) {
    if (!FIELD.test(k) || [out.procedureField, out.parametersField].includes(k)) throw AppError.badRequest(`Fixed field "${k}" is not a valid or free field name.`);
    const v = extra[k];
    if (!['string', 'number', 'boolean'].includes(typeof v) || String(v).length > 200) throw AppError.badRequest(`Fixed field "${k}" must be short text, a number or true / false.`);
    out.extraFields[k] = v;
  }
  return out;
}

/** The API reply in the gateway shape; failures as AppError (sign-in refused 403, API failure 400 / 502). */
function normalizeResponse(contract, reply) {
  return shared.normalizeResponse(contract, reply, (statusCode, code, message) => new AppError(statusCode, code, message));
}

module.exports = { DEFAULT_CONTRACT, normalizeContract, buildRequest, normalizeResponse, readPath };
