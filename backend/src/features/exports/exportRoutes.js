'use strict';

const express = require('express');
const { validate } = require('../../shared/middleware/validate');
const { z, idParam } = require('../../shared/validation/commonSchemas');
const { dbContext } = require('../../shared/utils/requestContext');
const exportService = require('./exportService');

const params = idParam('projectId');
/** ?projectVersionId= exports a recorded version snapshot (FR-SCR-004); omitted = current designs. */
const query = z.object({ projectVersionId: z.coerce.number().int().positive().optional() });

/** Mounted at /api/projects/:projectId/exports */
const router = express.Router({ mergeParams: true });

/** POST /api/projects/:projectId/exports/check - dry run */
router.post('/check', validate({ params, query }), async (req, res) => {
  res.json(await exportService.checkExport(req.valid.params.projectId, dbContext(req), req.valid.query.projectVersionId));
});

/** POST /api/projects/:projectId/exports - returns the project ZIP */
router.post('/', validate({ params, query }), async (req, res) => {
  const out = await exportService.exportProject(
    req.valid.params.projectId,
    req.user,
    { ...dbContext(req), clientIp: req.ip },
    req.valid.query.projectVersionId,
    // The project's code changes (uploaded after an earlier download) are part of the downloaded app.
    { codeChanges: 'download' },
  );
  res.set({
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${out.fileName}"`,
    'X-Content-Checksum': out.checksum,
    'X-Export-Warnings': String(out.warnings.length),
    'X-Code-Changes': String(out.codeChanges ? out.codeChanges.applied.length + out.codeChanges.packages.length : 0),
    'X-Code-Change-Conflicts': String(out.codeChanges ? out.codeChanges.skipped.length : 0),
    'Access-Control-Expose-Headers': 'Content-Disposition, X-Content-Checksum, X-Export-Warnings, X-Code-Changes, X-Code-Change-Conflicts',
  });
  res.status(201).send(out.buffer);
});

module.exports = router;
