'use strict';

const express = require('express');
const { validate } = require('../../shared/middleware/validate');
const { z, pagingQuery, idParam } = require('../../shared/validation/commonSchemas');
const { dbContext } = require('../../shared/utils/requestContext');
const auditService = require('./auditService');

const MODULE_VALUES = ['Auth', 'Users', 'Projects', 'Versions', 'Screens', 'Designs', 'Settings', 'Generation', 'Gateway', 'Preview'];

const auditQuery = pagingQuery.extend({
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  projectId: z.coerce.number().int().positive().optional(),
  module: z.enum(MODULE_VALUES).optional(),
  userName: z.string().trim().max(100).optional(),
  fromDate: z.coerce.date().optional(),
  toDate: z.coerce.date().optional(),
});

/** GET /api/audit-logs */
const auditRouter = express.Router();
auditRouter.get('/', validate({ query: auditQuery }), async (req, res) => {
  res.json(await auditService.listAuditLogs(req.valid.query, dbContext(req)));
});

/** GET /api/projects/:projectId/audit-logs (mounted under projects) */
const projectAuditRouter = express.Router({ mergeParams: true });
projectAuditRouter.get('/', validate({ params: idParam('projectId'), query: auditQuery }), async (req, res) => {
  const filters = { ...req.valid.query, projectId: req.valid.params.projectId };
  res.json(await auditService.listAuditLogs(filters, dbContext(req)));
});

module.exports = { auditRouter, projectAuditRouter, MODULE_VALUES };
