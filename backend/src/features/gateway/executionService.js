'use strict';
const { explainError } = require('../../shared/errors/errorDetails');

/**
 * Gateway executions (FR-BND-006/007, NFR-005, FR-PRV-002, AC-BND-002).
 * Every attempt - allowed, denied or failed - writes one Gateway audit row (Rule 07).
 * Parameter values are never written to the audit log; only their names.
 */
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { AppError } = require('../../shared/errors/AppError');
const { logger } = require('../../shared/logging/logger');
const { config } = require('../../shared/config');
const { businessDb, notConfigured } = require('./businessDbClient');
const { decideExecution, ENVIRONMENTS } = require('./gatewayPolicy');
const { coerceParameters } = require('./parameterRules');
const crypto = require('node:crypto');
const { recordCall } = require('../appLog/callRecorder');

/**
 * Where a mapped operation runs (V9 Increment 4): the project SQL connection named by the operation's
 * project mapping (ConnectionID). No .env or environment fallback is permitted.
 * The pool key includes a digest of the stored settings, so a changed connection gets a new pool.
 */
async function resolveTarget(projectId, operation, environment, req) {
  const row = await executeProcedureSingle(
    'MobileCode_ProjectSqlObjectMap_ResolveConnectionsp',
    [param.int('ProjectID', Number(projectId)), param.int('OperationID', operation.operationId)],
    { correlationId: req.correlationId },
  );
  if (!row || !row.ConnectionID) throw new AppError(403, 'PROJECT_DB_NOT_MAPPED', 'Map an active project database connection in Studio before execution.');
  const { decrypt } = require('../projects/projectSqlConnectionService');
  const digest = crypto
    .createHash('sha256')
    .update([row.ServerName, row.PortNumber, row.DatabaseName, row.LoginName, row.PasswordEncrypted, row.EncryptConnection, row.TrustServerCertificate].join('|'))
    .digest('hex')
    .slice(0, 16);
  return {
    dataSource: row.DataSourceName,
    connection: 'project',
    target: {
      key: `project:${projectId}:${row.ConnectionID}:${digest}`,
      label: `project connection "${row.ConnectionName}"`,
      db: {
        server: row.ServerName,
        port: row.PortNumber,
        database: row.DatabaseName,
        user: row.LoginName,
        password: decrypt(row.PasswordEncrypted),
        encrypt: Boolean(row.EncryptConnection),
        trustServerCertificate: Boolean(row.TrustServerCertificate),
        poolMax: 5,
      },
    },
  };
}

function toOperationRow(row) {
  if (!row) return null;
  return {
    operationId: row.OperationID,
    operationKey: row.OperationKey,
    procedureName: row.ProcedureName,
    environment: row.Environment,
    accessType: row.AccessType,
    riskLevel: row.RiskLevel,
    allowedRoles: row.AllowedRoles,
    timeoutSeconds: row.TimeoutSeconds,
    parameters: row.ParametersJson ? JSON.parse(row.ParametersJson) : [],
  };
}

async function audit(req, { operation, operationKey, environment, outcome, details }) {
  try {
    await executeProcedure(
      'MobileCode_AuditLog_Insertsp',
      [
        param.nvarchar('ModuleName', 'Gateway', 50),
        param.nvarchar('ActionName', details.source === 'discovery' ? 'SampleRun' : 'Execute', 50),
        param.nvarchar('UserName', req.user ? req.user.userName : 'anonymous', 100),
        param.nvarchar('CorrelationID', req.correlationId, 64),
        param.nvarchar('EntityType', 'GatewayOperation', 50),
        param.nvarchar('EntityID', operation ? String(operation.operationId) : String(operationKey).slice(0, 50), 50),
        param.int('ProjectID', null),
        param.nvarchar('Outcome', outcome, 20),
        param.nvarchar('Details', JSON.stringify({ operationKey, environment, ...details }).slice(0, 4000), 4000),
        param.nvarchar('ClientIP', (req.ip || '').slice(0, 64), 64),
      ],
      { correlationId: req.correlationId },
    );
  } catch (err) {
    // An audit failure must not hide the original outcome; it is logged for operators.
    logger.error({ correlationId: req.correlationId, module: 'gateway', action: 'audit', errorMessage: err.message }, 'Gateway audit write failed');
  }
}

/** Business procedure THROW (50000+) text is shown as written; other failures get a clear message. Admin also sees `technical`. */
function toClientError(err, operation) {
  return explainError(err, { source: 'Business database', procedure: operation && operation.procedureName, userThrow: 'project' });
}

async function runOperation(operation, environment, parameterValues, { readOnly, req, source, target = environment, dataSource = null, connection = 'legacy', projectId = null }) {
  const startedAt = Date.now();
  const base = {
    connection,
    dataSource,
    projectId,
    accessType: operation.accessType,
    riskLevel: operation.riskLevel,
    caller: req.user ? req.user.role : 'Anonymous',
    source,
    parameters: Object.keys(parameterValues || {}),
  };
  try {
    if (!businessDb.isConfigured(target)) throw notConfigured(target);
    const params = coerceParameters(operation.parameters, parameterValues);
    const timeoutSeconds = Math.min(operation.timeoutSeconds || config.gateway.maxTimeoutSeconds, config.gateway.maxTimeoutSeconds);
    const result = await businessDb.execute(target, operation.procedureName, params, {
      timeoutMs: timeoutSeconds * 1000,
      maxRows: config.gateway.maxRowsPerResultSet,
      readOnly,
    });
    const durationMs = Date.now() - startedAt;
    await audit(req, {
      operation,
      operationKey: operation.operationKey,
      environment,
      outcome: 'Success',
      details: {
        ...base,
        durationMs,
        rowCounts: result.resultSets.map((rs) => rs.rowCount),
        truncated: result.resultSets.some((rs) => rs.truncated),
        rolledBack: readOnly,
      },
    });
    return { ...result, durationMs };
  } catch (err) {
    const clientError = toClientError(err, operation);
    await audit(req, {
      operation,
      operationKey: operation.operationKey,
      environment,
      outcome: 'Failure',
      details: { ...base, durationMs: Date.now() - startedAt, error: clientError.code, sqlNumber: err.number ?? null },
    });
    throw clientError;
  }
}

function toResponse(operation, environmentKey, result) {
  return {
    operationKey: operation.operationKey,
    environment: environmentKey,
    accessType: operation.accessType,
    rowLimit: config.gateway.maxRowsPerResultSet,
    durationMs: result.durationMs,
    resultSets: result.resultSets.map((rs, index) => ({ index, columns: rs.columns, rows: rs.rows, rowCount: rs.rowCount, truncated: rs.truncated })),
    outputParameters: result.outputParameters || {},
    returnValue: result.returnValue ?? null,
  };
}

/**
 * Project-allowed procedure ("connectionId:schema.procedure") of a project whose Execution Mode is Generic API:
 * checked against the project's allowed list, then sent to the company API with the server-side credentials.
 * Other execution modes keep their behaviour (registry operations below; a project key is not an operation there).
 */
async function executeProjectProcedure({ environment: environmentKey, operationKey, parameters, projectId }, req) {
  const environment = ENVIRONMENTS[environmentKey] || null;
  if (!environment) throw new AppError(404, 'UNKNOWN_ENVIRONMENT', 'Unknown environment.');
  if (!Number.isSafeInteger(Number(projectId)) || Number(projectId) <= 0) throw AppError.forbidden('Project context is required for SQL execution.');
  const genericApi = require('../genericApi/genericApiService');
  const session = req.appSession || null;
  if (session) {
    // Installed app (Increment 90): the session decides the project, environment, user and device.
    if (session.projectId !== Number(projectId)) throw AppError.forbidden('This session belongs to another app.');
    if (session.environment !== environmentKey) throw AppError.forbidden('This session belongs to another environment. Sign in again.');
  } else {
    if (!req.user) throw new AppError(401, 'APP_SESSION_REQUIRED', 'Sign in to the app first.');
    const { checkProject } = require('../../shared/security/projectAccess');
    await checkProject(req, Number(projectId), 'read');
    if ((await genericApi.executionMode(req, Number(projectId))) !== 'GENERIC_API') throw new AppError(404, 'OPERATION_NOT_FOUND', 'Unknown operation.');
  }
  req.monitorProjectId = Number(projectId);
  const startedAt = Date.now();
  const row = await genericApi.findAllowedProcedure(req, Number(projectId), { key: operationKey });
  const auditBase = {
    connection: session ? 'appSession' : 'genericApi',
    projectId: Number(projectId),
    caller: session ? `app:${session.userId}` : req.user.role,
    device: session ? session.deviceId : undefined,
    source: 'app',
    parameters: Object.keys(parameters || {}),
  };
  // App Monitor call details: parameters (masked) always, results as the project's capture settings allow.
  const call = { projectId: Number(projectId), environment: environmentKey, operation: row ? `${row.SchemaName}.${row.ProcedureName}` : String(operationKey), parameters: parameters || {}, appUser: session ? session.userId : req.user.userName, startedAt };
  if (!row) {
    await audit(req, { operation: null, operationKey, environment, outcome: 'Denied', details: { ...auditBase, reason: 'NOT_ALLOWED' } });
    const denied = AppError.forbidden('SQL operation is not mapped to this project.');
    await recordCall(req, { ...call, error: { code: denied.code, message: denied.message } });
    throw denied;
  }
  try {
    const result = session
      ? await require('../appSession/appSessionService').runForApp(req, Number(projectId), row, parameters || {}, environmentKey, { userId: session.userId, deviceId: session.deviceId, apiToken: session.apiToken })
      : await genericApi.executeAllowed(req, Number(projectId), row, parameters || {}, environment);
    await audit(req, { operation: null, operationKey, environment, outcome: 'Success', details: { ...auditBase, durationMs: Date.now() - startedAt, httpStatus: result.httpStatus, rowCounts: (result.resultSets || []).map((r) => r.rowCount) } });
    await recordCall(req, { ...call, mode: result.httpStatus !== undefined ? 'Generic API' : 'Direct SP', result, durationMs: result.durationMs ?? Date.now() - startedAt });
    return {
      operationKey,
      environment: environmentKey,
      accessType: 'Write',
      rowLimit: 1000,
      durationMs: result.durationMs,
      resultSets: (result.resultSets || []).map((rs, index) => ({ index, columns: rs.columns || Object.keys((rs.rows || [])[0] || {}), rows: rs.rows || [], rowCount: rs.rowCount ?? (rs.rows || []).length, truncated: Boolean(rs.truncated) })),
      outputParameters: result.outputParameters || {},
      returnValue: result.returnValue ?? null,
    };
  } catch (err) {
    await audit(req, { operation: null, operationKey, environment, outcome: 'Failure', details: { ...auditBase, durationMs: Date.now() - startedAt, error: err.code || 'APP_CALL_FAILED' } });
    const clientError = err instanceof AppError ? err : explainError(err, { source: session ? 'App call' : 'Generic API', procedure: `${row.SchemaName}.${row.ProcedureName}`, userThrow: 'project' });
    await recordCall(req, { ...call, error: { code: clientError.code, message: clientError.message } });
    throw clientError;
  }
}

/** POST /api/gateway/environments/:environment/operations/:operationKey/executions */
async function executeOperation({ environment: environmentKey, operationKey, parameters, confirmWrite, projectId }, req) {
  if (/^\d+:/.test(String(operationKey))) return executeProjectProcedure({ environment: environmentKey, operationKey, parameters, projectId }, req);
  const environment = ENVIRONMENTS[environmentKey] || null;
  const row = environment
    ? await executeProcedureSingle(
        'MobileCode_GatewayOperation_GetByKeysp',
        [param.nvarchar('OperationKey', operationKey, 100), param.nvarchar('Environment', environment, 20)],
        { correlationId: req.correlationId },
      )
    : null;
  const operation = toOperationRow(row);
  const decision = decideExecution({
    operation: operation && { ...operation, allowedRoles: operation.allowedRoles },
    environment: environmentKey,
    caller: req.user || null,
    confirmWrite,
  });
  const source = req.user ? 'studio' : 'app';
  if (!decision.allowed) {
    await audit(req, {
      operation,
      operationKey,
      environment: environment || environmentKey,
      outcome: 'Denied',
      details: { caller: req.user ? req.user.role : 'Anonymous', source, reason: decision.code, message: decision.message },
    });
    throw new AppError(decision.status, decision.code, decision.message);
  }
  // Fail closed: a registered operation is not executable unless explicitly mapped to the project.
  if (!Number.isSafeInteger(Number(projectId)) || Number(projectId) <= 0) throw AppError.forbidden('Project context is required for SQL execution.');
  if (!req.user) throw AppError.forbidden('Authenticated project identity is required for SQL execution.');
  const { checkProject } = require('../../shared/security/projectAccess');
  await checkProject(req, Number(projectId), 'read');
  // Only attach project context after server-side authorization succeeds.
  req.monitorProjectId = Number(projectId);
  const mapped = await executeProcedureSingle('MobileCode_ProjectSqlObjectMap_Checksp', [param.int('ProjectID', Number(projectId)),param.int('OperationID', operation.operationId)], {correlationId:req.correlationId});
  if (!mapped?.Allowed) throw AppError.forbidden('SQL operation is not mapped to this project.');
  const where = await resolveTarget(projectId, operation, environment, req);
  const call = { projectId: Number(projectId), environment: environmentKey, operation: operation.procedureName, mode: 'Direct SP', parameters: parameters || {}, appUser: req.user.userName, startedAt: Date.now() };
  let result;
  try {
    result = await runOperation(operation, environment, parameters, { readOnly: decision.readOnly, req, source, ...where, projectId: Number(projectId) });
  } catch (err) {
    await recordCall(req, { ...call, error: { code: err.code, message: err.message } });
    throw err;
  }
  await recordCall(req, { ...call, result, durationMs: result.durationMs });
  return toResponse(operation, environmentKey, result);
}

/** Sample run for schema discovery (Administrator, Read operations, always rolled back). */
async function executeForDiscovery(op, parameters, req) {
  const operation = { ...op, allowedRoles: op.allowedRoles.join(',') };
  return runOperation(operation, op.environment, parameters, { readOnly: true, req, source: 'discovery' });
}

module.exports = { executeOperation, executeForDiscovery };
