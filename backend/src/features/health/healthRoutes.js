'use strict';

const express = require('express');
const { executeProcedureSingle } = require('../../shared/db/procedureClient');
const { logger } = require('../../shared/logging/logger');

const router = express.Router();

/** GET /api/health - liveness plus database reachability (via MobileCode_Health_Checksp). */
router.get('/', async (req, res) => {
  try {
    const row = await executeProcedureSingle('MobileCode_Health_Checksp', [], { correlationId: req.correlationId });
    res.json({ status: 'ok', database: row && row.IsHealthy ? 'ok' : 'unknown', time: new Date().toISOString() });
  } catch (err) {
    logger.warn({ correlationId: req.correlationId, module: 'health', action: 'db-check', errorCode: err.code }, 'Database health check failed');
    res.status(503).json({ status: 'degraded', database: 'unavailable', time: new Date().toISOString() });
  }
});

module.exports = router;
