'use strict';
/**
 * /api/projects/:projectId/code-changes - files changed by hand after download (see codeChangeService.js).
 *   GET    /                  current changes: files, packages, conflicts with the Studio's current app
 *   GET    /sets/:setId       one set (a build request's), for the Admin's review
 *   POST   /preview           (ZIP body) what an upload would keep; nothing is saved        Project Manager
 *   POST   /?note=            (ZIP body) keep the upload's changed files (replaces current)  Project Manager
 *   DELETE /                  remove the changes                                             Project Manager
 *   POST   /resolve           { path } "Keep my version" after a conflict                    Project Manager
 *   POST   /download?setId=   ZIP with only the changed files                                Admin, Project Manager
 */
const express = require('express');
const { AppError } = require('../../shared/errors/AppError');
const { dbContext } = require('../../shared/utils/requestContext');
const { checkProject } = require('../../shared/security/projectAccess');
const exportService = require('../exports/exportService');
const service = require('./codeChangeService');

const router = express.Router({ mergeParams: true });
const zipBody = express.raw({ type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'], limit: 30 * 1024 * 1024 + 1024 });

const projectIdOf = (req) => {
  const id = Number(req.params.projectId);
  if (!Number.isSafeInteger(id) || id < 1) throw AppError.badRequest('Invalid project ID.');
  return id;
};
const managerOnly = (req) => {
  if (req.user.role !== 'Project Manager') throw AppError.forbidden('Only the Project Manager uploads or changes code changes.');
};
const parsePackages = (json) => {
  try {
    return JSON.parse(json || '[]');
  } catch {
    return [];
  }
};

/** A set as the Studio shows it: files with their conflict, packages. */
function view(loaded, result) {
  const conflicts = new Map(service.findConflicts(loaded.files, result).map((c) => [c.path, c.reason]));
  const { set } = loaded;
  return {
    codeChangeSetId: set.CodeChangeSetID,
    note: set.Note,
    isCurrent: Boolean(set.IsCurrent),
    comparedWith: set.ComparedWith,
    uploadedBy: set.UploadedByName,
    uploadedAtUtc: set.UploadedAtUtc,
    endedAtUtc: set.EndedAtUtc,
    packages: parsePackages(set.PackageChangesJson),
    files: loaded.files.map((f) => ({
      path: f.FilePath,
      changeType: f.ChangeType,
      sizeBytes: f.SizeBytes,
      conflict: conflicts.get(f.FilePath) || null,
      resolvedBy: f.ResolvedByName || null,
      resolvedAtUtc: f.ResolvedAtUtc || null,
    })),
    conflictCount: conflicts.size,
  };
}

router.get('/', async (req, res) => {
  const projectId = projectIdOf(req);
  await checkProject(req, projectId);
  const ctx = dbContext(req);
  const loaded = await service.getSet(projectId, ctx);
  if (!loaded) return res.json({ current: null });
  res.json({ current: view(loaded, await exportService.generateCurrent(projectId, ctx)) });
});

router.get('/sets/:setId', async (req, res) => {
  const projectId = projectIdOf(req);
  await checkProject(req, projectId);
  const ctx = dbContext(req);
  const loaded = await service.getSet(projectId, ctx, Number(req.params.setId) || -1);
  if (!loaded) throw AppError.notFound('Code changes not found.');
  res.json({ set: view(loaded, await exportService.generateCurrent(projectId, ctx)) });
});

async function compareUpload(req) {
  managerOnly(req);
  const projectId = projectIdOf(req);
  await checkProject(req, projectId, 'manage');
  const ctx = dbContext(req);
  const uploaded = await service.readUpload(req.body);
  const result = await exportService.generateCurrent(projectId, ctx);
  return { projectId, ctx, compared: service.compare(uploaded, result) };
}

const summary = (compared) => ({
  comparedWith: compared.comparedWith,
  files: compared.files.map(({ path, changeType, sizeBytes }) => ({ path, changeType, sizeBytes })),
  packages: compared.packages,
  ignored: compared.ignored,
});

router.post('/preview', zipBody, async (req, res) => {
  const { compared } = await compareUpload(req);
  res.json(summary(compared));
});

router.post('/', zipBody, async (req, res) => {
  const { projectId, ctx, compared } = await compareUpload(req);
  if (!compared.files.length && !compared.packages.length) throw AppError.badRequest('No changed files: the upload is the same as the Studio app.');
  const note = String(req.query.note || '').trim().slice(0, 500);
  const setId = await service.save(projectId, req.user.userId, note, compared, ctx);
  res.status(201).json({ codeChangeSetId: setId, ...summary(compared) });
});

router.delete('/', async (req, res) => {
  managerOnly(req);
  const projectId = projectIdOf(req);
  await checkProject(req, projectId, 'manage');
  await service.remove(projectId, req.user.userId, dbContext(req));
  res.status(204).end();
});

router.post('/resolve', express.json(), async (req, res) => {
  managerOnly(req);
  const projectId = projectIdOf(req);
  await checkProject(req, projectId, 'manage');
  const filePath = String(req.body?.path || '');
  if (!filePath || filePath.length > 400) throw AppError.badRequest('Choose the file.');
  const ctx = dbContext(req);
  // The change now counts as made on the Studio's current file (none if the Studio no longer creates it).
  const current = service.generatedHashes(await exportService.generateCurrent(projectId, ctx)).get(filePath) || null;
  await service.resolve(projectId, req.user.userId, filePath, current, ctx);
  res.json({ path: filePath, resolved: true });
});

router.post('/download', async (req, res) => {
  const projectId = projectIdOf(req);
  if (!['Admin', 'Project Manager'].includes(req.user.role)) throw AppError.forbidden();
  await checkProject(req, projectId);
  const setId = req.query.setId ? Number(req.query.setId) : null;
  const loaded = await service.getSet(projectId, dbContext(req), setId);
  if (!loaded) throw AppError.notFound('Code changes not found.');
  const buffer = await service.readZip(loaded.set);
  res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="code-changes-project${projectId}-set${loaded.set.CodeChangeSetID}.zip"` });
  res.send(buffer);
});

module.exports = router;
