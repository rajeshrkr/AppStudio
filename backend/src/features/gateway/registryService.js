'use strict';

/**
 * Gateway operation registry (FR-BND-006, OD-01) and discovery (FR-BND-004).
 * Registry data lives in the metadata database (MobileCode_ procedures, Rule 02);
 * discovery reads the environment's business database through businessDbClient.
 */
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { auditParams, dbContext } = require('../../shared/utils/requestContext');
const { toIso, toRowVersion, fromRowVersion } = require('../../shared/utils/mappers');
const { AppError } = require('../../shared/errors/AppError');
const { config } = require('../../shared/config');
const { businessDb } = require('./businessDbClient');
const { ENVIRONMENTS, rolesOf } = require('./gatewayPolicy');
const { inferResultSets, checkResultSets, normalizeResultSets } = require('./schemaInference');

const parseJson = (text, fallback) => {
  if (text == null) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
};

function toOperation(row) {
  return {
    operationId: row.OperationID,
    operationKey: row.OperationKey,
    procedureName: row.ProcedureName,
    environment: row.Environment,
    accessType: row.AccessType,
    riskLevel: row.RiskLevel,
    allowedRoles: rolesOf({ allowedRoles: row.AllowedRoles }),
    timeoutSeconds: row.TimeoutSeconds,
    hasResultSchema: row.HasResultSchema !== undefined ? Boolean(row.HasResultSchema) : row.ResultSetsJson != null,
    schemaSource: row.SchemaSource ?? null,
    createdBy: row.CreatedBy,
    createdDate: toIso(row.CreatedDate),
    updatedBy: row.UpdatedBy ?? null,
    updatedDate: toIso(row.UpdatedDate),
    ...(row.RowVer !== undefined ? { rowVersion: toRowVersion(row.RowVer) } : {}),
    ...(row.ParametersJson !== undefined
      ? {
          parameters: parseJson(row.ParametersJson, []),
          resultSets: parseJson(row.ResultSetsJson, null),
          schemaUpdatedBy: row.SchemaUpdatedBy ?? null,
          schemaUpdatedDate: toIso(row.SchemaUpdatedDate),
        }
      : {}),
  };
}

function envNameOf(key) {
  const name = ENVIRONMENTS[key];
  if (!name) throw AppError.notFound('Unknown environment. Use development or testing.');
  return name;
}

function splitProcedureName(procedureName) {
  const [schema, name] = String(procedureName).split('.');
  return { schema, name };
}

async function listOperations({ environment, accessType, search }, ctx) {
  const { recordsets } = await executeProcedure(
    'MobileCode_GatewayOperation_Listsp',
    [
      param.nvarchar('Environment', environment ?? null, 20),
      param.nvarchar('AccessType', accessType ?? null, 10),
      param.nvarchar('Search', search ?? null, 100),
    ],
    ctx,
  );
  return { items: (recordsets[0] || []).map(toOperation) };
}

async function getOperation(operationId, ctx) {
  return toOperation(await executeProcedureSingle('MobileCode_GatewayOperation_GetByIdsp', [param.int('OperationID', operationId)], ctx));
}

/** Reads the procedure's parameters from the environment; refuses procedures the gateway login cannot see. */
async function discoverParameters(environment, procedureName) {
  const { schema, name } = splitProcedureName(procedureName);
  const parameters = await businessDb.getProcedureParameters(environment, schema, name);
  if (!parameters) {
    throw AppError.badRequest(`Procedure ${procedureName} was not found in ${environment}, or the gateway login cannot execute it.`, [
      { field: 'procedureName', message: 'Not found or not executable by the gateway login.' },
    ]);
  }
  return parameters;
}

function operationParams(body, parameters) {
  return [
    param.nvarchar('OperationKey', body.operationKey, 100),
    param.nvarchar('ProcedureName', body.procedureName, 261),
    param.nvarchar('Environment', body.environment, 20),
    param.nvarchar('AccessType', body.accessType, 10),
    param.nvarchar('RiskLevel', body.riskLevel, 20),
    param.nvarchar('AllowedRoles', body.allowedRoles.join(','), 200),
    param.int('TimeoutSeconds', body.timeoutSeconds),
    param.nvarchar('ParametersJson', JSON.stringify(parameters), null),
  ];
}

async function createOperation(body, req) {
  const parameters = await discoverParameters(body.environment, body.procedureName);
  const row = await executeProcedureSingle('MobileCode_GatewayOperation_Createsp', [...operationParams(body, parameters), ...auditParams(req)], dbContext(req));
  return toOperation(row);
}

async function updateOperation(operationId, body, req) {
  const parameters = await discoverParameters(body.environment, body.procedureName);
  const row = await executeProcedureSingle(
    'MobileCode_GatewayOperation_Updatesp',
    [
      param.int('OperationID', operationId),
      ...operationParams(body, parameters),
      param.binary('RowVer', fromRowVersion(body.rowVersion), 8),
      ...auditParams(req),
    ],
    dbContext(req),
  );
  return toOperation(row);
}

async function deleteOperation(operationId, req) {
  await executeProcedure('MobileCode_GatewayOperation_Deletesp', [param.int('OperationID', operationId), ...auditParams(req)], dbContext(req));
}

async function saveResultSchema(operationId, { resultSets, source }, req) {
  const problems = checkResultSets(resultSets);
  if (problems.length) throw AppError.badRequest('The field list is not valid.', problems);
  const row = await executeProcedureSingle(
    'MobileCode_GatewayOperationSchema_Savesp',
    [
      param.int('OperationID', operationId),
      param.nvarchar('ResultSetsJson', JSON.stringify(normalizeResultSets(resultSets)), null),
      param.nvarchar('SchemaSource', source, 20),
      ...auditParams(req),
    ],
    dbContext(req),
  );
  return toOperation(row);
}

/** Environments the gateway serves, whether each is configured, and the URL apps use. */
function listEnvironments() {
  return {
    items: Object.entries(ENVIRONMENTS).map(([key, name]) => ({
      key,
      name,
      configured: businessDb.isConfigured(name),
      publicBaseUrl: config.gateway.publicBaseUrls[key] || null,
    })),
  };
}

/** Procedures visible to the gateway login, marked with the operations already registered (discovery != registration). */
async function listProcedures(environmentKey, ctx) {
  const environment = envNameOf(environmentKey);
  const [procedures, registered] = await Promise.all([businessDb.listProcedures(environment), listOperations({ environment }, ctx)]);
  const byProcedure = new Map();
  registered.items.forEach((o) => {
    const key = o.procedureName.toLowerCase();
    byProcedure.set(key, [...(byProcedure.get(key) || []), o.operationKey]);
  });
  return {
    environment,
    items: procedures
      .map((p) => {
        const procedureName = `${p.schema}.${p.name}`;
        return { procedureName, registeredAs: byProcedure.get(procedureName.toLowerCase()) || [] };
      })
      .sort((a, b) => a.procedureName.localeCompare(b.procedureName)),
  };
}

async function getProcedureParameters(environmentKey, procedureName) {
  const environment = envNameOf(environmentKey);
  return { environment, procedureName, parameters: await discoverParameters(environment, procedureName) };
}

/**
 * Proposes a result-set field list from a sample run (Read operations only, rolled back).
 * Nothing is stored until the Administrator saves it.
 */
async function discoverResultSchema(operationId, { parameters }, req, executeForDiscovery) {
  const op = await getOperation(operationId, dbContext(req));
  if (op.accessType !== 'Read') {
    throw AppError.badRequest('Sample runs are only for Read operations. Enter the fields of a Write operation manually.');
  }
  const result = await executeForDiscovery(op, parameters, req);
  return {
    operationId,
    resultSets: inferResultSets(result.resultSets),
    samples: result.resultSets.map((rs) => ({ rowCount: rs.rowCount, truncated: rs.truncated, rows: rs.rows.slice(0, 5) })),
  };
}

/**
 * Registry entries (both environments) for the operation identifiers a design or project uses,
 * in the shape the generator's gateway-binding checks expect.
 */
async function registryForOperationKeys(keys, ctx) {
  const lookups = [];
  [...new Set(keys)].forEach((operationKey) =>
    Object.values(ENVIRONMENTS).forEach((environment) =>
      lookups.push(
        executeProcedureSingle(
          'MobileCode_GatewayOperation_GetByKeysp',
          [param.nvarchar('OperationKey', operationKey, 100), param.nvarchar('Environment', environment, 20)],
          ctx,
        ),
      ),
    ),
  );
  return (await Promise.all(lookups)).filter(Boolean).map((row) => ({
    operationKey: row.OperationKey,
    environment: row.Environment,
    accessType: row.AccessType,
    riskLevel: row.RiskLevel,
    allowedRoles: rolesOf({ allowedRoles: row.AllowedRoles }),
    parameters: parseJson(row.ParametersJson, []),
    resultSets: parseJson(row.ResultSetsJson, null),
  }));
}

module.exports = {
  registryForOperationKeys,
  listOperations,
  getOperation,
  createOperation,
  updateOperation,
  deleteOperation,
  saveResultSchema,
  listEnvironments,
  listProcedures,
  getProcedureParameters,
  discoverResultSchema,
  toOperation,
};
