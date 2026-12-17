'use strict';

const express = require('express');
const { validate } = require('../../shared/middleware/validate');
const { z, idParam } = require('../../shared/validation/commonSchemas');
const { auditParams, dbContext } = require('../../shared/utils/requestContext');
const designService = require('./designService');

const screenParams = idParam('screenId');
const versionParams = screenParams.extend({ versionNo: z.coerce.number().int().positive() });
const saveBody = z.object({
  design: z.record(z.any(), { required_error: 'design is required.', invalid_type_error: 'design must be a JSON object.' }),
  comment: z.string().trim().max(500).optional().nullable(),
  expectedVersionNo: z.number().int().min(0).optional().nullable(),
});

/** Mounted at /api/screens/:screenId/design */
const router = express.Router({ mergeParams: true });

router.get('/', validate({ params: screenParams }), async (req, res) => {
  res.json(await designService.getCurrentDesign(req.valid.params.screenId, dbContext(req)));
});

router.put('/', validate({ params: screenParams, body: saveBody }), async (req, res) => {
  const saved = await designService.saveDesign(req.valid.params.screenId, req.valid.body, auditParams(req), dbContext(req));
  res.json(saved);
});

/** POST /api/screens/:screenId/design/validation - validate without saving */
router.post('/validation', validate({ params: screenParams, body: saveBody.pick({ design: true }) }), async (req, res) => {
  res.json(await designService.validateOnly(req.valid.params.screenId, req.valid.body.design, dbContext(req)));
});

router.get('/versions', validate({ params: screenParams }), async (req, res) => {
  res.json(await designService.listVersions(req.valid.params.screenId, dbContext(req)));
});

router.get('/versions/:versionNo', validate({ params: versionParams }), async (req, res) => {
  res.json(await designService.getVersion(req.valid.params.screenId, req.valid.params.versionNo, dbContext(req)));
});

module.exports = router;
