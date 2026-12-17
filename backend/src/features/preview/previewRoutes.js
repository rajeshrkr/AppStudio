'use strict';

const express = require('express');
const { validate } = require('../../shared/middleware/validate');
const { z, idParam } = require('../../shared/validation/commonSchemas');
const { previewLimiter } = require('../../shared/security/securityMiddleware');
const { dbContext } = require('../../shared/utils/requestContext');
const preview = require('./previewService');

const params = idParam('projectId');
const environment = z.enum(['development', 'testing'], { message: 'Environment must be development or testing.' });
const restBody = z.object({
  environment,
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  path: z.string().min(1).max(400),
  query: z.record(z.string(), z.any()).optional(),
  body: z.any().optional(),
  confirmWrite: z.boolean().optional(),
});
const uploadBody = z.object({
  environment,
  target: z.object({ method: z.enum(['POST', 'PUT']).optional(), path: z.string().min(1).max(400), field: z.string().max(64).optional() }),
  file: z.object({ name: z.string().min(1).max(255), mimeType: z.string().max(100).nullable().optional(), contentBase64: z.string().min(1) }),
  confirmWrite: z.boolean().optional(),
});

/** Mounted at /api/projects/:projectId/preview (Studio sign-in required). */
const router = express.Router({ mergeParams: true });

/** GET - saved designs and settings the browser preview runs (FR-PRV-001). */
router.get('/', validate({ params }), async (req, res) => {
  res.json(await preview.getPreviewData(req.valid.params.projectId, dbContext(req)));
});

/** POST /rest-calls - one REST data-source call relayed to the project's Dev/Test API. */
router.post('/rest-calls', previewLimiter(), validate({ params, body: restBody }), async (req, res) => {
  res.json(await preview.callRest(req.valid.params.projectId, req.valid.body, req.user, { ...dbContext(req), clientIp: req.ip }));
});

/** POST /uploads - a File Upload relayed to the project's Dev/Test API as multipart/form-data. */
router.post('/uploads', previewLimiter(), validate({ params, body: uploadBody }), async (req, res) => {
  res.json(await preview.uploadFile(req.valid.params.projectId, req.valid.body, req.user, { ...dbContext(req), clientIp: req.ip }));
});

/**
 * GET /api/preview-sandbox/script-worker.js - the Custom JavaScript sandbox worker (public static code).
 * Its own CSP allows evaluating the step's code inside the worker only, and no network access at all.
 */
const sandboxRouter = express.Router();
const WORKER_FILE = require('path').join(__dirname, 'sandbox', 'scriptWorker.js');
sandboxRouter.get('/script-worker.js', (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'");
  res.setHeader('Cache-Control', 'no-cache');
  res.type('application/javascript').sendFile(WORKER_FILE);
});

module.exports = router;
module.exports.sandboxRouter = sandboxRouter;
