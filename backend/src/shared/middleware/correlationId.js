'use strict';

const crypto = require('crypto');

const HEADER_NAME = 'X-Correlation-ID';
const SAFE_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/** Accepts a well-formed inbound correlation ID or creates one; echoes it on the response. */
function correlationId(req, res, next) {
  const inbound = req.get(HEADER_NAME);
  req.correlationId = inbound && SAFE_ID_PATTERN.test(inbound) ? inbound : crypto.randomUUID();
  res.set(HEADER_NAME, req.correlationId);
  next();
}

module.exports = { correlationId, HEADER_NAME };
