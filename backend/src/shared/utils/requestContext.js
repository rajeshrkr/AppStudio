'use strict';

const { param } = require('../db/procedureClient');

/** Audit context parameters passed to every write procedure (Rule 07). */
function auditParams(req) {
  return [
    param.nvarchar('UserName', req.user ? req.user.userName : 'anonymous', 100),
    param.nvarchar('CorrelationID', req.correlationId, 64),
    param.nvarchar('ClientIP', (req.ip || '').slice(0, 64), 64),
  ];
}

function dbContext(req) {
  return { correlationId: req.correlationId };
}

module.exports = { auditParams, dbContext };
