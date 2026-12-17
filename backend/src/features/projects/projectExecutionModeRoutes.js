'use strict';
/**
 * Project > Execution Mode: Direct SP Call, API Call or Generic API (company single generic API).
 * GET returns the settings without secrets; PUT saves them (Project Manager); POST /test runs one allowed procedure
 * through the Generic API on a chosen environment (Project Manager / Developer). All database access is through
 * MobileCode_ProjectExecutionMode_*_sp.
 */
const express = require('express');
const { executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { checkProject } = require('../../shared/security/projectAccess');
const { requireRole } = require('../../shared/security/authenticate');
const { AppError } = require('../../shared/errors/AppError');
const { encrypt } = require('../apiEndpoints/apiCredentialService');
const { DEFAULT_CONTRACT, normalizeContract } = require('../genericApi/genericApiContract');
const genericApi = require('../genericApi/genericApiService');

const router = express.Router({ mergeParams: true });
const MODES = new Set(['DIRECT_SP', 'REST_API', 'GENERIC_API']);
const AUTH_TYPES = new Set(['None', 'ApiKey', 'Bearer', 'Basic']);
const URL_KEYS = ['genericApiUrlDev', 'genericApiUrlTest', 'genericApiUrlProd'];
const isUrl = (v) => {
  if (!v) return true;
  try {
    const u = new URL(v);
    return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password && !u.hash;
  } catch {
    return false;
  }
};
const projectIdOf = (req) => Number(req.params.projectId);

router.use(async (req, res, next) => {
  try {
    if (!Number.isSafeInteger(projectIdOf(req)) || projectIdOf(req) <= 0) throw AppError.badRequest('Invalid project ID');
    await checkProject(req, req.params.projectId, req.method === 'GET' ? 'read' : 'manage');
    next();
  } catch (e) {
    next(e);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const v = await executeProcedureSingle('MobileCode_ProjectExecutionMode_Get_sp', [param.int('ProjectID', projectIdOf(req))], dbContext(req));
    let contract = DEFAULT_CONTRACT;
    try {
      if (v && v.ContractJson) contract = normalizeContract(JSON.parse(v.ContractJson));
    } catch {
      contract = DEFAULT_CONTRACT;
    }
    res.json({
      mode: (v && v.ExecutionMode) || 'DIRECT_SP',
      genericApiUrlDev: (v && v.GenericApiUrlDev) || '',
      genericApiUrlTest: (v && v.GenericApiUrlTest) || '',
      genericApiUrlProd: (v && v.GenericApiUrlProd) || '',
      contract,
      authType: (v && v.AuthType) || 'None',
      authHeaderName: (v && v.AuthHeaderName) || '',
      // How generated apps reach the Generic API: STUDIO (through the Studio server) or DIRECT (no middle server).
      appConnection: (v && v.AppConnection) || 'STUDIO',
      hasSecret: Boolean(v && v.HasSecret),
      hasTestToken: Boolean(v && v.HasTestToken),
      updatedAtUtc: (v && v.UpdatedAtUtc) || null,
    });
  } catch (e) {
    next(e);
  }
});

router.put('/', requireRole('Project Manager'), async (req, res, next) => {
  try {
    const b = { ...(req.body || {}) };
    if (!MODES.has(b.mode)) throw AppError.badRequest('Select Direct SP, API Call or Generic API');
    // Fields not sent keep their saved values (e.g. switching only the mode keeps the Generic API mapping and key).
    const current = await executeProcedureSingle('MobileCode_ProjectExecutionMode_Get_sp', [param.int('ProjectID', projectIdOf(req))], dbContext(req));
    let savedContract = {};
    try {
      savedContract = current && current.ContractJson ? JSON.parse(current.ContractJson) : {};
    } catch {
      savedContract = {};
    }
    for (const k of URL_KEYS) if (b[k] === undefined && current) b[k] = current[`G${k.slice(1)}`] || '';
    for (const k of URL_KEYS) {
      if (b[k] != null && (typeof b[k] !== 'string' || b[k].length > 400 || !isUrl(b[k]))) throw AppError.badRequest(`Invalid ${k}`);
    }
    if (b.mode === 'GENERIC_API' && !URL_KEYS.some((k) => typeof b[k] === 'string' && b[k].trim())) throw AppError.badRequest('Configure at least one Generic API URL');
    if (b.genericApiUrlProd && !b.genericApiUrlProd.trim().startsWith('https://')) throw AppError.badRequest('Production Generic API requires HTTPS');
    const contract = normalizeContract(b.contract === undefined ? savedContract : b.contract || {});
    const authType = b.authType === undefined ? (current && current.AuthType) || 'None' : b.authType;
    if (b.authHeaderName === undefined && current) b.authHeaderName = current.AuthHeaderName || '';
    if (!AUTH_TYPES.has(authType)) throw AppError.badRequest('Unknown authentication type.');
    const header = typeof b.authHeaderName === 'string' ? b.authHeaderName.trim() : '';
    if (authType === 'ApiKey' && (!/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(header) || ['host', 'authorization', 'cookie', 'content-type', 'accept'].includes(header.toLowerCase()))) {
      throw AppError.badRequest('Enter the API key header name, e.g. X-API-Key.');
    }
    const appConnection = b.appConnection === undefined ? (current && current.AppConnection) || 'STUDIO' : b.appConnection;
    if (!['STUDIO', 'DIRECT'].includes(appConnection)) throw AppError.badRequest('Choose how apps connect: through the Studio server or directly.');
    // Direct: the app itself calls the Generic API, so a shared key would sit inside the APK for anyone to read.
    if (appConnection === 'DIRECT' && b.mode === 'GENERIC_API' && authType !== 'None') {
      throw AppError.badRequest('Apps that call the Generic API directly cannot use a shared key (it would be inside the APK). Set "Sign-in to the Generic API" to None and use a per-user token, or connect through the Studio server.');
    }
    if (appConnection === 'DIRECT' && b.mode === 'GENERIC_API' && b.genericApiUrlProd && !b.genericApiUrlProd.trim().startsWith('https://')) {
      throw AppError.badRequest('Production Generic API requires HTTPS');
    }
    const secret = typeof b.secret === 'string' && b.secret ? b.secret : null;
    const user = typeof b.username === 'string' && b.username ? b.username : null;
    if (secret && secret.length > 4000) throw AppError.badRequest('The secret is too long.');
    if (authType === 'Basic' && secret && !user) throw AppError.badRequest('Enter the user name for Basic sign-in.');
    if (authType !== 'None' && !secret && (!current || !current.HasSecret || current.AuthType !== authType)) {
      throw AppError.badRequest('Enter the secret (key, token or password) for this sign-in type.');
    }
    // Test token (Increment 96): a test user's API token for Preview and Test call. Not sent = keep the saved one.
    const testToken = typeof b.testToken === 'string' ? b.testToken.trim() : '';
    if (testToken && (testToken.length > 4000 || /[\r\n]/.test(testToken))) throw AppError.badRequest('The test token is not valid.');
    const testTokenAction = testToken ? 'Set' : b.clearTestToken === true ? 'Clear' : 'Keep';
    await executeProcedureSingle(
      'MobileCode_ProjectExecutionMode_Save_sp',
      [
        param.int('ProjectID', projectIdOf(req)),
        param.nvarchar('ExecutionMode', b.mode, 20),
        param.nvarchar('GenericApiUrlDev', b.genericApiUrlDev?.trim() || null, 400),
        param.nvarchar('GenericApiUrlTest', b.genericApiUrlTest?.trim() || null, 400),
        param.nvarchar('GenericApiUrlProd', b.genericApiUrlProd?.trim() || null, 400),
        param.nvarchar('ContractJson', JSON.stringify(contract)),
        param.nvarchar('AuthType', authType, 12),
        param.nvarchar('AuthHeaderName', authType === 'ApiKey' ? header : null, 64),
        param.nvarchar('UsernameEncrypted', authType === 'Basic' && user ? encrypt(user) : null),
        param.nvarchar('SecretEncrypted', secret ? encrypt(secret) : null),
        param.bit('KeepSecret', !secret),
        param.nvarchar('TestTokenEncrypted', testToken ? encrypt(testToken) : null),
        param.nvarchar('TestTokenAction', testTokenAction, 5),
        param.int('UpdatedBy', req.user.userId),
        param.nvarchar('AppConnection', appConnection, 10),
      ],
      dbContext(req),
    );
    res.json({ saved: true, mode: b.mode, appConnection });
  } catch (e) {
    next(e);
  }
});

/** Test call: { allowedProcedureId, environment, inputs } -> the normalized reply (as Preview and the app get it). */
router.post('/test', requireRole('Project Manager', 'Developer'), async (req, res, next) => {
  try {
    const b = req.body || {};
    const environment = ['Development', 'Testing', 'Production'].includes(b.environment) ? b.environment : 'Development';
    const row = await genericApi.findAllowedProcedure(req, projectIdOf(req), { allowedProcedureId: Number(b.allowedProcedureId) });
    if (!row) throw AppError.forbidden('Choose a stored procedure from the project\'s allowed list.');
    const result = await genericApi.executeAllowed(req, projectIdOf(req), row, b.inputs || {}, environment, { includeReply: true });
    res.json({ environment, procedure: `${row.SchemaName}.${row.ProcedureName}`, ...result });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
