'use strict';
/**
 * /api/app - used by installed apps (no Studio sign-in).
 *   POST /:projectId/:environment/login   run the project's login procedure; on OK open a session
 *   POST /logout                          end the session of the X-App-Session header
 */
const express = require('express');
const { validate } = require('../../shared/middleware/validate');
const { z } = require('../../shared/validation/commonSchemas');
const { gatewayLimiter, signInLimiter } = require('../../shared/security/securityMiddleware');
const service = require('./appSessionService');

const router = express.Router();
const loginParams = z.object({ projectId: z.coerce.number().int().positive(), environment: z.enum(['development', 'testing'], { message: 'Environment must be development or testing.' }) });
const loginBody = z.object({
  deviceId: z.string().min(8, 'The app did not send a valid device ID.').max(128),
  platform: z.string().max(20).optional(),
  deviceName: z.string().max(100).optional(),
  appVersion: z.string().max(30).optional(),
  parameters: z.record(z.string(), z.any()).default({}),
});

router.post('/:projectId/:environment/login', signInLimiter(), validate({ params: loginParams, body: loginBody }), async (req, res) => {
  const { projectId, environment } = req.valid.params;
  res.json(await service.login(req, projectId, environment, req.valid.body));
});

router.post('/logout', gatewayLimiter(), async (req, res) => {
  res.json(await service.logout(req));
});

module.exports = router;
