'use strict';
/**
 * /api/projects/:projectId/resources - Project assets (pictures). The Project Manager uploads; developers pick them
 * in the Screen Designer; the generated app packages the ones its screens use (assets/resources/<key>.webp).
 *
 *   GET    /settings                 resource folder                                   project members
 *   PUT    /settings                 change the folder (only while there are no assets) Project Manager
 *   GET    /                         assets: name, key, category, size, used by screens project members
 *   POST   /                         upload { name, category, data (base64) }          Project Manager
 *   PUT    /:resourceId              replace the picture (same name and key)           Project Manager
 *   POST   /convert                  convert older uploads to WebP and give them a key  Project Manager
 *   GET    /:resourceId/file         the stored WebP                                   project members
 *   DELETE /:resourceId              remove (refused while a screen uses it)            Project Manager
 *
 * Every upload is converted on the server (assetProcessor.js): one format (WebP), a fixed size per category, icons all
 * 192 x 192. The original file is not kept. Database access through MobileCode_ProjectResource*_sp only.
 */
const express = require('express');
const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');
const { z } = require('zod');
const { resourceRefs } = require('rnlcs-generator');
const { validate } = require('../../shared/middleware/validate');
const { projectAccess, managerOnly } = require('../../shared/security/projectAccess');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { AppError } = require('../../shared/errors/AppError');
const { processAsset } = require('./assetProcessor');
const { folder, rootDir, validFolder } = require('./resourceStore');

const router = express.Router({ mergeParams: true });
const base = z.object({ projectId: z.coerce.number().int().positive() });
const itemParams = base.extend({ resourceId: z.coerce.number().int().positive() });
const imageData = z.string().min(10).max(7000000);
const categories = z.enum(resourceRefs.ASSET_CATEGORIES);

const username = (req) => String(req.user?.userName || req.user?.username || req.user?.userId || 'system').slice(0, 100);
const decode = (data) => Buffer.from(String(data).replace(/^data:[^,]*,/, ''), 'base64');

/** Asset keys used by the project's screens: Map key -> [screen names]. */
async function usesByKey(projectId, ctx) {
  const { recordsets } = await executeProcedure('MobileCode_Project_GetExportDatasp', [param.int('ProjectID', projectId), param.int('ProjectVersionID', null)], ctx);
  const uses = new Map();
  (recordsets[1] || []).forEach((s) => {
    let design = null;
    try {
      design = s.DesignJson ? JSON.parse(s.DesignJson) : null;
    } catch {
      design = null;
    }
    const keys = new Set(resourceRefs.resourceUses(design).map((u) => u.key));
    try {
      const landing = s.LandingConfigJson ? JSON.parse(s.LandingConfigJson) : null;
      if (landing && resourceRefs.isResourceRef(landing.logoUri)) keys.add(resourceRefs.resourceKeyOf(landing.logoUri));
    } catch {
      /* ignore a broken landing config */
    }
    keys.forEach((k) => uses.set(k, [...(uses.get(k) || []), s.ScreenName]));
  });
  return uses;
}

const view = (projectId, x, uses) => ({
  ...x,
  url: `/api/projects/${projectId}/resources/${x.ResourceID}/file`,
  converted: x.ContentType === 'image/webp' && Boolean(x.ResourceKey),
  usedBy: (x.ResourceKey && uses.get(x.ResourceKey)) || [],
});

/** Writes the converted picture under a new file name. */
async function store(projectId, ctx, picture) {
  const dir = await folder(projectId, ctx);
  await fs.mkdir(dir, { recursive: true });
  const name = `${crypto.randomUUID()}.webp`;
  await fs.writeFile(path.join(dir, name), picture.data, { flag: 'wx', mode: 0o600 });
  return { dir, name };
}

router.get('/settings', projectAccess(), validate({ params: base }), async (req, res, next) => {
  try {
    const r = await executeProcedureSingle('MobileCode_ProjectResourceSettings_Get_sp', [param.int('ProjectID', req.valid.params.projectId)], dbContext(req));
    res.json({ resourcePath: r?.ResourcePath || `project-${req.valid.params.projectId}`, rules: resourceRefs.ASSET_RULES });
  } catch (e) {
    next(e);
  }
});

router.put('/settings', managerOnly, projectAccess('manage'), validate({ params: base, body: z.object({ resourcePath: z.string().trim().min(1).max(180) }) }), async (req, res, next) => {
  try {
    const { resourcePath } = req.valid.body;
    if (!validFolder(resourcePath)) return res.status(400).json({ message: 'Use a relative path containing letters, numbers, hyphens, underscores and / only.' });
    const id = req.valid.params.projectId;
    const ctx = dbContext(req);
    const previous = await executeProcedureSingle('MobileCode_ProjectResourceSettings_Get_sp', [param.int('ProjectID', id)], ctx);
    if (previous?.ResourcePath && previous.ResourcePath !== resourcePath) {
      const rows = await executeProcedure('MobileCode_ProjectResource_List_sp', [param.int('ProjectID', id)], ctx);
      if (rows.recordsets[0]?.length) return res.status(409).json({ message: 'Resource path cannot change while resources exist. Remove or migrate them first.' });
    }
    await fs.mkdir(path.resolve(rootDir(), resourcePath), { recursive: true });
    await executeProcedure('MobileCode_ProjectResourceSettings_Save_sp', [param.int('ProjectID', id), param.nvarchar('ResourcePath', resourcePath, 180), param.nvarchar('UpdatedBy', username(req), 100)], ctx);
    res.json({ resourcePath });
  } catch (e) {
    next(e);
  }
});

router.get('/', projectAccess(), validate({ params: base }), async (req, res, next) => {
  try {
    const id = req.valid.params.projectId;
    const ctx = dbContext(req);
    const r = await executeProcedure('MobileCode_ProjectResource_List_sp', [param.int('ProjectID', id)], ctx);
    const uses = await usesByKey(id, ctx).catch(() => new Map());
    res.json({ items: (r.recordsets[0] || []).map((x) => view(id, x, uses)), rules: resourceRefs.ASSET_RULES });
  } catch (e) {
    next(e);
  }
});

router.post('/', managerOnly, projectAccess('manage'), validate({ params: base, body: z.object({ name: z.string().trim().min(1).max(120), category: categories, data: imageData }) }), async (req, res, next) => {
  try {
    const id = req.valid.params.projectId;
    const ctx = dbContext(req);
    const { name, category, data } = req.valid.body;
    const key = resourceRefs.resourceKeyFromName(name);
    if (!key) throw AppError.badRequest('Give the asset a name that starts with a letter, e.g. "Home icon".');
    const picture = await processAsset(decode(data), category);
    const saved = await store(id, ctx, picture);
    try {
      const r = await executeProcedureSingle(
        'MobileCode_ProjectResource_Add_sp',
        [
          param.int('ProjectID', id),
          param.nvarchar('ResourceName', name, 120),
          param.nvarchar('Category', category, 30),
          param.nvarchar('FileName', saved.name, 120),
          param.nvarchar('ContentType', picture.contentType, 40),
          param.bigInt('FileSize', picture.data.length),
          param.nvarchar('CreatedBy', username(req), 100),
          param.nvarchar('ResourceKey', key, 60),
          param.int('Width', picture.width),
          param.int('Height', picture.height),
        ],
        ctx,
      );
      res.status(201).json({ id: r.ResourceID, key, width: picture.width, height: picture.height, fileSize: picture.data.length, url: `/api/projects/${id}/resources/${r.ResourceID}/file` });
    } catch (e) {
      await fs.unlink(path.join(saved.dir, saved.name)).catch(() => {});
      throw e;
    }
  } catch (e) {
    next(e);
  }
});

router.put('/:resourceId', managerOnly, projectAccess('manage'), validate({ params: itemParams, body: z.object({ data: imageData }) }), async (req, res, next) => {
  try {
    const { projectId, resourceId } = req.valid.params;
    const ctx = dbContext(req);
    const current = await executeProcedureSingle('MobileCode_ProjectResource_Get_sp', [param.int('ProjectID', projectId), param.int('ResourceID', resourceId)], ctx);
    if (!current) throw AppError.notFound('Asset not found.');
    const picture = await processAsset(decode(req.valid.body.data), current.Category);
    const saved = await store(projectId, ctx, picture);
    let old;
    try {
      old = await executeProcedureSingle(
        'MobileCode_ProjectResource_Replace_sp',
        [
          param.int('ProjectID', projectId),
          param.int('ResourceID', resourceId),
          param.nvarchar('FileName', saved.name, 120),
          param.nvarchar('ContentType', picture.contentType, 40),
          param.bigInt('FileSize', picture.data.length),
          param.int('Width', picture.width),
          param.int('Height', picture.height),
          param.nvarchar('UpdatedBy', username(req), 100),
          param.nvarchar('ResourceKey', current.ResourceKey ? null : resourceRefs.resourceKeyFromName(current.ResourceName), 60),
        ],
        ctx,
      );
    } catch (e) {
      await fs.unlink(path.join(saved.dir, saved.name)).catch(() => {});
      throw e;
    }
    if (old?.OldFileName) await fs.unlink(path.join(saved.dir, path.basename(old.OldFileName))).catch(() => {});
    res.json({ id: resourceId, width: picture.width, height: picture.height, fileSize: picture.data.length });
  } catch (e) {
    next(e);
  }
});

/** Older uploads (kept as uploaded, without a key): converted to WebP in their category's size and given a key. */
router.post('/convert', managerOnly, projectAccess('manage'), validate({ params: base }), async (req, res, next) => {
  try {
    const id = req.valid.params.projectId;
    const ctx = dbContext(req);
    const dir = await folder(id, ctx);
    const r = await executeProcedure('MobileCode_ProjectResource_List_sp', [param.int('ProjectID', id)], ctx);
    const items = r.recordsets[0] || [];
    const taken = new Set(items.map((x) => x.ResourceKey).filter(Boolean));
    const result = { converted: [], failed: [] };
    for (const x of items.filter((i) => i.ContentType !== 'image/webp' || !i.ResourceKey)) {
      try {
        let key = x.ResourceKey || resourceRefs.resourceKeyFromName(x.ResourceName) || `asset_${x.ResourceID}`;
        if (!x.ResourceKey) {
          for (let n = 2; taken.has(key); n += 1) key = `${(resourceRefs.resourceKeyFromName(x.ResourceName) || 'asset').slice(0, 55)}_${n}`;
          taken.add(key);
        }
        const category = resourceRefs.ASSET_RULES[x.Category] ? x.Category : 'image';
        const picture = await processAsset(await fs.readFile(path.join(dir, path.basename(x.FileName))), category);
        const saved = await store(id, ctx, picture);
        const old = await executeProcedureSingle(
          'MobileCode_ProjectResource_Replace_sp',
          [
            param.int('ProjectID', id),
            param.int('ResourceID', x.ResourceID),
            param.nvarchar('FileName', saved.name, 120),
            param.nvarchar('ContentType', picture.contentType, 40),
            param.bigInt('FileSize', picture.data.length),
            param.int('Width', picture.width),
            param.int('Height', picture.height),
            param.nvarchar('UpdatedBy', username(req), 100),
            param.nvarchar('ResourceKey', x.ResourceKey ? null : key, 60),
          ],
          ctx,
        );
        if (old?.OldFileName && old.OldFileName !== saved.name) await fs.unlink(path.join(dir, path.basename(old.OldFileName))).catch(() => {});
        result.converted.push({ id: x.ResourceID, name: x.ResourceName, key });
      } catch (e) {
        result.failed.push({ id: x.ResourceID, name: x.ResourceName, reason: e.code === 'ENOENT' ? 'The file is missing on the server.' : e.message });
      }
    }
    res.json(result);
  } catch (e) {
    next(e);
  }
});

router.get('/:resourceId/file', projectAccess(), validate({ params: itemParams }), async (req, res, next) => {
  try {
    const { projectId, resourceId } = req.valid.params;
    const ctx = dbContext(req);
    const r = await executeProcedureSingle('MobileCode_ProjectResource_Get_sp', [param.int('ProjectID', projectId), param.int('ResourceID', resourceId)], ctx);
    if (!r) return res.status(404).json({ message: 'Resource not found' });
    const file = path.join(await folder(projectId, ctx), path.basename(r.FileName));
    res.set('Content-Type', r.ContentType);
    res.set('Cache-Control', 'private, max-age=300');
    res.send(await fs.readFile(file));
  } catch (e) {
    if (e.code === 'ENOENT') return res.status(404).json({ message: 'Resource file missing' });
    next(e);
  }
});

router.delete('/:resourceId', managerOnly, projectAccess('manage'), validate({ params: itemParams }), async (req, res, next) => {
  try {
    const { projectId, resourceId } = req.valid.params;
    const ctx = dbContext(req);
    const current = await executeProcedureSingle('MobileCode_ProjectResource_Get_sp', [param.int('ProjectID', projectId), param.int('ResourceID', resourceId)], ctx);
    if (!current) return res.status(404).json({ message: 'Resource not found' });
    const used = current.ResourceKey ? (await usesByKey(projectId, ctx)).get(current.ResourceKey) || [] : [];
    if (used.length) throw new AppError(409, 'RESOURCE_IN_USE', `"${current.ResourceName}" is used by ${used.join(', ')}. Change those screens first, or Replace the picture.`);
    const r = await executeProcedureSingle('MobileCode_ProjectResource_Remove_sp', [param.int('ProjectID', projectId), param.int('ResourceID', resourceId)], ctx);
    if (!r?.Affected) return res.status(404).json({ message: 'Resource not found' });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

module.exports = router;
module.exports.usesByKey = usesByKey;
