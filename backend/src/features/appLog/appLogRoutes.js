'use strict';
/**
 * /api/app/:projectId/logs - installed apps (no Studio sign-in) send errors that never reached this server.
 * Direct SP and Generic API apps both use it; the project ID decides where the entries go (see appLogService).
 * Only the fields below are kept; anything else in the request is dropped.
 */
const express = require('express');
const { validate } = require('../../shared/middleware/validate');
const { z } = require('../../shared/validation/commonSchemas');
const { appLogLimiter } = require('../../shared/security/securityMiddleware');
const service = require('./appLogService');

const router = express.Router();
const DAY = 86400000;

const params = z.object({ projectId: z.coerce.number().int().positive() });
const entry = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{4,36}$/, 'Invalid entry reference.'),
  at: z
    .string()
    .max(30)
    .refine((v) => {
      const t = Date.parse(v);
      return Number.isFinite(t) && t > Date.now() - 8 * DAY && t < Date.now() + DAY;
    }, 'Entry time must be within the last 7 days.'),
  type: z.enum(['network', 'timeout', 'crash', 'screen-error']),
  screen: z.string().max(120).default(''),
  message: z.string().max(300).default(''),
  path: z
    .string()
    .max(200)
    .regex(/^(\/[^?#\s]*)?$/, 'Invalid path.')
    .default(''),
  durationMs: z.number().int().min(0).max(3_600_000).default(0),
});
const body = z.object({
  environment: z.string().max(20).default(''),
  appVersion: z.string().max(30).default(''),
  packageName: z
    .string()
    .max(150)
    .regex(/^([A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+)?$/, 'Invalid package name.')
    .default(''),
  platform: z.string().max(20).default(''),
  entries: z.array(entry).min(1, 'No log entries.').max(50, 'At most 50 entries per upload.'),
});

router.post('/:projectId/logs', appLogLimiter(), validate({ params, body }), async (req, res) => {
  res.status(202).json(await service.receive(req, req.valid.params.projectId, req.valid.body));
});

module.exports = router;
