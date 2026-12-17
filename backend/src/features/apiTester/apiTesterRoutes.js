'use strict';
/**
 * /api/api-tester - the Studio's API Tester page (like Postman). Admin and Project Manager only (app.js).
 *   POST /send   { method, url, headers: [{ key, value }], body, timeoutSeconds, followRedirects, allowSelfSigned }
 * Calls any http(s) address from the Studio server. Nothing is saved; each call is audited (module "API Tester")
 * with method, host, path, status and time only.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { validate } = require('../../shared/middleware/validate');
const { AppError } = require('../../shared/errors/AppError');
const { dbContext } = require('../../shared/utils/requestContext');
const { recordAudit } = require('../audit/auditService');
const tester = require('./apiTesterService');

const router = express.Router();

const perUser = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `api-tester:${req.user ? req.user.userId : req.ip}`,
  handler: (req, res, next) => next(AppError.tooManyRequests('At most 60 test calls a minute. Please wait a moment.')),
});

const body = z.object({
  method: z.enum(tester.METHODS),
  url: z.string().min(1).max(4000),
  headers: z.array(z.object({ key: z.string().max(200), value: z.string().max(8000) })).max(60).default([]),
  body: z.string().max(4 * 1024 * 1024).nullable().optional(),
  timeoutSeconds: z.number().int().min(1).max(120).default(30),
  followRedirects: z.boolean().default(true),
  allowSelfSigned: z.boolean().default(false),
});

router.post('/send', perUser, validate({ body }), async (req, res, next) => {
  const ctx = dbContext(req);
  const input = req.valid.body;
  let target = null;
  try {
    target = tester.parseUrl(input.url);
  } catch (e) {
    return next(AppError.badRequest(e.message));
  }
  try {
    const result = await tester.send(input);
    await recordAudit(
      {
        module: 'API Tester',
        action: input.method,
        userName: req.user && req.user.userName,
        entityType: 'URL',
        entityId: target.host.slice(0, 50),
        outcome: result.ok && result.status < 400 ? 'Success' : 'Failed',
        // Never the query, headers or body.
        details: { host: target.host, path: target.pathname.slice(0, 300), status: result.ok ? result.status : null, error: result.ok ? undefined : result.code, ms: result.timeMs, bytes: result.ok ? result.sizeBytes : undefined, redirects: result.redirects.length || undefined },
        clientIp: req.ip,
      },
      ctx,
    );
    res.json(result);
  } catch (e) {
    if (e instanceof tester.ApiTesterError) return next(AppError.badRequest(e.message));
    return next(e);
  }
});

module.exports = router;
