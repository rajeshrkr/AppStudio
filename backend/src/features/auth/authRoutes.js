'use strict';

const express = require('express');
const { validate } = require('../../shared/middleware/validate');
const { z } = require('../../shared/validation/commonSchemas');
const { authenticate } = require('../../shared/security/authenticate');
const { signInLimiter } = require('../../shared/security/securityMiddleware');
const authService = require('./authService');

const loginBody = z.object({
  userName: z.string({ required_error: 'User name is required.' }).trim().min(1, 'User name is required.').max(100),
  password: z.string({ required_error: 'Password is required.' }).min(1, 'Password is required.').max(200),
});

const router = express.Router();

/** POST /api/auth/login */
router.post('/login', signInLimiter(), validate({ body: loginBody }), async (req, res) => {
  const result = await authService.login(req.valid.body, { correlationId: req.correlationId, clientIp: req.ip });
  res.json(result);
});

/** GET /api/auth/me */
router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
