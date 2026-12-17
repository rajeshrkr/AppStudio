'use strict';

const { executeProcedure, param } = require('../../shared/db/procedureClient');
const { toIso, toPagination } = require('../../shared/utils/mappers');
const { logger } = require('../../shared/logging/logger');

function toAuditEntry(row) {
  let details = row.Details;
  try {
    details = row.Details ? JSON.parse(row.Details) : null;
  } catch {
    // Non-JSON details are returned as text.
  }
  return {
    auditId: Number(row.AuditID),
    correlationId: row.CorrelationID,
    userName: row.UserName,
    module: row.ModuleName,
    action: row.ActionName,
    entityType: row.EntityType,
    entityId: row.EntityID,
    projectId: row.ProjectID,
    projectName: row.ProjectName || null,
    outcome: row.Outcome,
    details,
    createdDate: toIso(row.CreatedDate),
  };
}

async function listAuditLogs(filters, ctx) {
  const { recordsets } = await executeProcedure(
    'MobileCode_AuditLog_Listsp',
    [
      param.int('ProjectID', filters.projectId ?? null),
      param.nvarchar('ModuleName', filters.module ?? null, 50),
      param.nvarchar('UserName', filters.userName ?? null, 100),
      param.nvarchar('Search', filters.search ?? null, 100),
      param.dateTime2('FromDate', filters.fromDate ?? null),
      param.dateTime2('ToDate', filters.toDate ?? null),
      param.int('PageNumber', filters.page),
      param.int('PageSize', filters.pageSize),
    ],
    ctx,
  );
  const rows = recordsets[0] || [];
  return { items: rows.map(toAuditEntry), pagination: toPagination(rows, filters.page, filters.pageSize) };
}

/**
 * Records an audit event that is not already written inside a transactional procedure
 * (e.g. sign-in success/failure). Failures are logged, never swallowed silently.
 */
async function recordAudit(entry, ctx) {
  try {
    await executeProcedure(
      'MobileCode_AuditLog_Insertsp',
      [
        param.nvarchar('ModuleName', entry.module, 50),
        param.nvarchar('ActionName', entry.action, 50),
        param.nvarchar('UserName', entry.userName ?? null, 100),
        param.nvarchar('CorrelationID', ctx.correlationId ?? null, 64),
        param.nvarchar('EntityType', entry.entityType ?? null, 50),
        param.nvarchar('EntityID', entry.entityId != null ? String(entry.entityId) : null, 50),
        param.int('ProjectID', entry.projectId ?? null),
        param.nvarchar('Outcome', entry.outcome || 'Success', 20),
        param.nvarchar('Details', entry.details ? JSON.stringify(entry.details) : null, 4000),
        param.nvarchar('ClientIP', entry.clientIp ?? null, 64),
      ],
      ctx,
    );
  } catch (err) {
    logger.error({ correlationId: ctx.correlationId, module: 'audit', action: entry.action, errorMessage: err.message }, 'Audit write failed');
  }
}

module.exports = { listAuditLogs, recordAudit, toAuditEntry };
