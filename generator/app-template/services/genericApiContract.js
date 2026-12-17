/**
 * Generic API contract, the part shared by the Studio server and generated apps (apps that call the Generic API
 * directly, Project > Execution Mode > "Directly"): the request body of one stored-procedure call and the reading of
 * the reply into { resultSets: [{ index, columns, rows, rowCount }], outputParameters, returnValue, message }.
 * Pure functions, no imports, no secrets. The Studio server adds the checks of the settings form
 * (backend/src/features/genericApi/genericApiContract.js).
 */
const PATH = /^\$(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d{1,3}\])*$/;
const MAX_ROWS = 1000;
const AUTH_WORDS = /authenticat|unauthori[sz]ed|not authori[sz]ed|invalid (auth)?token|token (is )?(invalid|expired|missing)|authtoken/i;

/** Error for a failed call: the server turns it into its AppError; the app into ApiError. */
const defaultFail = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });

/** Defaults: POST { "procedureName": "dbo.Name", "parameters": { "Name": value } }; reply { resultSets, outputParameters, returnValue, message }. */
export const DEFAULT_CONTRACT = Object.freeze({
  method: 'POST',
  procedureField: 'procedureName',
  includeSchema: true,
  parametersField: 'parameters',
  parametersStyle: 'object', // 'object' -> { Name: value }, 'array' -> [{ name, value }]
  arrayNameField: 'name',
  arrayValueField: 'value',
  parameterPrefix: '', // '' or '@'
  extraFields: {}, // fixed text fields sent with every call, e.g. { "appCode": "MOBILE" }
  // Per-user token (Increment 96): header that carries the signed-in user's API token, e.g. "Authtoken". '' = off.
  // The token itself is never part of the contract: it comes from the user's session on the Studio server.
  userTokenHeader: '',
  response: {
    resultSetsPath: '$.resultSets', // array of row arrays, array of { rows }, or an object of arrays ({ Table: [...], Table1: [...] })
    rowsField: 'rows',
    returnValuePath: '$.returnValue',
    outputParametersPath: '$.outputParameters',
    successPath: '', // optional, e.g. $.success
    successValue: 'true',
    messagePath: '$.message',
  },
});

/** The JSON body for one call. parameters: { Name: value } (no @), values already checked by the caller. */
export function buildRequest(contract, { schema, procedure, parameters }) {
  const name = contract.includeSchema ? `${schema}.${procedure}` : procedure;
  const entries = Object.entries(parameters || {}).map(([k, v]) => [`${contract.parameterPrefix}${k.replace(/^@/, '')}`, v === undefined ? null : v]);
  const params =
    contract.parametersStyle === 'array'
      ? entries.map(([k, v]) => ({ [contract.arrayNameField]: k, [contract.arrayValueField]: v }))
      : Object.fromEntries(entries);
  return { ...contract.extraFields, [contract.procedureField]: name, [contract.parametersField]: params };
}

/** Reads $.a.b[0].c from a value; undefined when missing. */
export function readPath(data, path) {
  if (!path) return undefined;
  if (!PATH.test(path)) return undefined;
  let cur = data;
  for (const part of path.slice(1).match(/\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\]/g) || []) {
    if (cur === null || cur === undefined) return undefined;
    cur = part.startsWith('[') ? cur[Number(part.slice(1, -1))] : cur[part.slice(1)];
  }
  return cur;
}

const isRow = (v) => v && typeof v === 'object' && !Array.isArray(v);
function toSet(value, rowsField, index) {
  let rows;
  if (Array.isArray(value)) rows = value;
  else if (isRow(value) && Array.isArray(value[rowsField])) rows = value[rowsField];
  else if (isRow(value)) rows = [value];
  else rows = [];
  rows = rows.filter(isRow);
  const truncated = rows.length > MAX_ROWS;
  rows = rows.slice(0, MAX_ROWS);
  return { index, columns: Object.keys(rows[0] || {}), rows, rowCount: rows.length, truncated };
}

// Names APIs commonly give result sets: Recordset1, Table, Table1, ResultSet2, recordsets (the SQL driver's own list).
const SET_NAME = /^(?:recordset|table|resultset|result_set|rs|dataset)(\d*)$/i;
const setOrder = (k) => {
  const m = SET_NAME.exec(k);
  return m && m[1] !== '' ? Number(m[1]) : -1;
};

/** Object of named sets ({ Recordset1: [...], Recordset2: [...] }) -> ordered list of sets, or null. */
function namedSets(value, rowsField) {
  if (!isRow(value)) return null;
  const keys = Object.keys(value).filter((k) => SET_NAME.test(k) && Array.isArray(value[k]));
  if (!keys.length) return null;
  keys.sort((a, b) => setOrder(a) - setOrder(b));
  return keys.slice(0, 20).map((k, i) => toSet(value[k], rowsField, i));
}

/**
 * Result sets from the configured path: [[rows]], [{ rows: [...] }], { Table: [...], Table1: [...] },
 * { Recordset1: [...] } or one row list. When nothing is at the path, the reply root is searched for those shapes.
 */
function readResultSets(data, response) {
  const value = response.resultSetsPath === '$' ? data : readPath(data, response.resultSetsPath);
  if (value === undefined || value === null) {
    if (isRow(data) && Array.isArray(data.recordsets)) return readResultSets(data, { ...response, resultSetsPath: '$.recordsets' });
    return namedSets(data, response.rowsField) || [];
  }
  if (Array.isArray(value)) {
    // A flat list of rows is one result set; a list of lists / sets is several.
    if (value.length && value.every((v) => isRow(v) && !Array.isArray(v[response.rowsField]))) return [toSet(value, response.rowsField, 0)];
    return value.slice(0, 20).map((v, i) => toSet(v, response.rowsField, i));
  }
  if (isRow(value) && Array.isArray(value[response.rowsField])) return [toSet(value, response.rowsField, 0)];
  const named = namedSets(value, response.rowsField);
  if (named) return named;
  if (isRow(value)) return Object.values(value).filter((v) => Array.isArray(v) || isRow(v)).slice(0, 20).map((v, i) => toSet(v, response.rowsField, i));
  return [];
}

/** Explains an empty mapping: where it looked and which fields the reply has. */
function mappingNote(data, response, sets) {
  if (sets.length) return null;
  const fields = isRow(data) ? Object.keys(data).slice(0, 15) : [];
  const shape = Array.isArray(data) ? 'a list' : fields.length ? `fields: ${fields.join(', ')}` : 'no JSON body';
  return `No result sets were found at ${response.resultSetsPath}. The reply has ${shape}. Set "Result sets path" to where the rows are (e.g. $.data or $.Recordset1).`;
}

/** Turns the API reply into the gateway response shape. Throws on HTTP or API failure with the API's message. */
export function normalizeResponse(contract, { statusCode, data }, fail = defaultFail) {
  const r = contract.response;
  const message = readPath(data, r.messagePath);
  const messageText = message === undefined || message === null ? '' : String(message).slice(0, 500);
  // Sign-in refused (HTTP 401 / 403, or a message like "Please authenticate"): its own code, so it is not mistaken
  // for a procedure failure. 403, not 401: a 401 would sign the Studio / app user out.
  if (statusCode === 401 || statusCode === 403 || AUTH_WORDS.test(messageText)) {
    if (!(statusCode >= 200 && statusCode < 300) || (r.successPath && String(readPath(data, r.successPath)).toLowerCase() !== String(r.successValue).toLowerCase())) {
      throw fail(403, 'GENERIC_API_UNAUTHORIZED', `The company API refused the sign-in${messageText ? `: "${messageText}"` : ` (HTTP ${statusCode})`}.`);
    }
  }
  if (!(statusCode >= 200 && statusCode < 300)) {
    throw fail(statusCode >= 500 ? 502 : 400, 'GENERIC_API_FAILED', messageText || `The company API returned HTTP ${statusCode}.`);
  }
  if (r.successPath) {
    const flag = readPath(data, r.successPath);
    if (String(flag).toLowerCase() !== String(r.successValue).toLowerCase()) {
      throw fail(400, 'GENERIC_API_FAILED', messageText || 'The company API reported a failure.');
    }
  }
  const output = readPath(data, r.outputParametersPath);
  const outputParameters = isRow(output) ? Object.fromEntries(Object.entries(output).map(([k, v]) => [k.replace(/^@/, ''), v])) : {};
  const returnValue = readPath(data, r.returnValuePath);
  const resultSets = readResultSets(data, r);
  return {
    resultSets,
    mappingNote: mappingNote(data, r, resultSets),
    outputParameters,
    returnValue: returnValue === undefined ? null : returnValue,
    message: messageText || null,
  };
}
