'use strict';

/**
 * /api/gateway
 *   Registry (FR-BND-006): any signed-in user reads; only Administrators register, change, unregister,
 *   discover procedures and store result-set fields.
 *   Executions (FR-BND-007): POST /environments/:environment/operations/:operationKey/executions,
 *   with or without a bearer token (Anonymous only where the operation allows it).
 */
const express = require('express');
const { validate } = require('../../shared/middleware/validate');
const { z, idParam, rowVersion } = require('../../shared/validation/commonSchemas');
const { authenticate, optionalAuthenticate, requireRole } = require('../../shared/security/authenticate');
const { gatewayLimiter } = require('../../shared/security/securityMiddleware');
const { dbContext } = require('../../shared/utils/requestContext');
const registry = require('./registryService');
const { executeOperation, executeForDiscovery } = require('./executionService');
const { optionalAppSession } = require('../appSession/appSessionService');

const OPERATION_KEY = /^[a-z][a-z0-9._-]{2,99}$/;
// Project-allowed procedure ("connectionId:schema.procedure"), used by Generic API projects.
const PROJECT_PROCEDURE_KEY = /^\d{1,9}:[A-Za-z_][A-Za-z0-9_]{0,127}\.[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const PROCEDURE_NAME = /^[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_][A-Za-z0-9_]*$/;
const environmentParam = z.object({ environment: z.enum(['development', 'testing'], { message: 'Environment must be development or testing.' }) });
const parametersObject = z.record(z.string(), z.any()).default({});

const operationBody = z.object({
  operationKey: z
    .string()
    .trim()
    .regex(OPERATION_KEY, 'Use lowercase letters, digits, dots, hyphens or underscores, starting with a letter (e.g. workorders.list).'),
  procedureName: z.string().trim().regex(PROCEDURE_NAME, 'Use schema.procedure, e.g. dbo.WorkOrder_List.'),
  environment: z.enum(['Development', 'Testing']),
  accessType: z.enum(['Read', 'Write']),
  riskLevel: z.enum(['Low', 'Medium', 'High', 'Unclassified']),
  allowedRoles: z
    .array(z.enum(['Developer', 'Project Manager', 'Admin', 'Anonymous']))
    .min(1, 'Choose at least one allowed role.')
    .transform((roles) => [...new Set(roles)]),
  timeoutSeconds: z.coerce.number().int().min(1, 'At least 1 second.').max(30, 'At most 30 seconds (NFR-005).'),
  rowVersion,
});
const listQuery = z.object({
  environment: z.enum(['Development', 'Testing']).optional(),
  accessType: z.enum(['Read', 'Write']).optional(),
  search: z.string().trim().max(100).optional(),
});
const schemaBody = z.object({ resultSets: z.array(z.any()).max(20), source: z.enum(['Discovered', 'Manual']) });
const executionBody = z.object({ parameters: parametersObject, confirmWrite: z.boolean().optional(), projectId: z.coerce.number().int().positive() });
const admin = requireRole('Admin');

const router = express.Router();

// ---------- executions (no blanket authentication: Anonymous may be allowed per operation) ----------
router.post(
  '/environments/:environment/operations/:operationKey/executions',
  gatewayLimiter(),
  optionalAuthenticate,
  optionalAppSession,
  validate({ params: environmentParam.extend({ operationKey: z.string().refine((k) => OPERATION_KEY.test(k) || PROJECT_PROCEDURE_KEY.test(k), 'Unknown operation.') }), body: executionBody }),
  async (req, res) => {
    const { environment, operationKey } = req.valid.params;
    res.json(await executeOperation({ environment, operationKey, ...req.valid.body }, req));
  },
);

// ---------- everything else needs a Studio sign-in ----------
router.use(authenticate);
router.use(requireRole('Admin')); // Registry is global; project-scoped manager mapping requires separate endpoints.

router.get('/environments', (req, res) => res.json(registry.listEnvironments()));
router.get('/environments/:environment/procedures', admin, validate({ params: environmentParam }), async (req, res) => {
  res.json(await registry.listProcedures(req.valid.params.environment, dbContext(req)));
});
router.get(
  '/environments/:environment/procedures/:procedureName/parameters',
  admin,
  validate({ params: environmentParam.extend({ procedureName: z.string().regex(PROCEDURE_NAME, 'Use schema.procedure.') }) }),
  async (req, res) => {
    res.json(await registry.getProcedureParameters(req.valid.params.environment, req.valid.params.procedureName));
  },
);

router.get('/operations', validate({ query: listQuery }), async (req, res) => {
  res.json(await registry.listOperations(req.valid.query, dbContext(req)));
});
router.post('/operations', admin, validate({ body: operationBody }), async (req, res) => {
  res.status(201).json(await registry.createOperation(req.valid.body, req));
});
router.get('/operations/:operationId', validate({ params: idParam('operationId') }), async (req, res) => {
  res.json(await registry.getOperation(req.valid.params.operationId, dbContext(req)));
});
router.put('/operations/:operationId', admin, validate({ params: idParam('operationId'), body: operationBody }), async (req, res) => {
  res.json(await registry.updateOperation(req.valid.params.operationId, req.valid.body, req));
});
router.delete('/operations/:operationId', admin, validate({ params: idParam('operationId') }), async (req, res) => {
  await registry.deleteOperation(req.valid.params.operationId, req);
  res.status(204).end();
});
router.put('/operations/:operationId/schema', admin, validate({ params: idParam('operationId'), body: schemaBody }), async (req, res) => {
  res.json(await registry.saveResultSchema(req.valid.params.operationId, req.valid.body, req));
});
router.post(
  '/operations/:operationId/schema-discoveries',
  admin,
  validate({ params: idParam('operationId'), body: z.object({ parameters: parametersObject }) }),
  async (req, res) => {
    res.json(await registry.discoverResultSchema(req.valid.params.operationId, req.valid.body, req, executeForDiscovery));
  },
);

module.exports = router;
