'use strict';
/**
 * Where project assets are kept: <STUDIO_RESOURCE_ROOT>/<project resource path>/<uuid>.webp (metadata in SQL Server,
 * MobileCode_ProjectResource). Used by the Resource Manager routes and by the export (the generated app packages the
 * assets its screens use).
 */
const path = require('path');
const fs = require('fs/promises');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');

const safePath = /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/;
const rootDir = () => path.resolve(process.env.STUDIO_RESOURCE_ROOT || path.join(process.cwd(), 'storage', 'project-resources'));
const validFolder = (s) => typeof s === 'string' && s.length <= 180 && safePath.test(s);

async function folder(projectId, ctx) {
  const row = await executeProcedureSingle('MobileCode_ProjectResourceSettings_Get_sp', [param.int('ProjectID', projectId)], ctx);
  const logical = row?.ResourcePath || `project-${projectId}`;
  if (!validFolder(logical)) throw new Error('Invalid resource folder configuration');
  const root = rootDir();
  const target = path.resolve(root, logical);
  if (!target.startsWith(root + path.sep)) throw new Error('Resource folder outside storage root');
  return target;
}

/**
 * The project's converted assets (WebP with a key) for the generator: [{ key, category, width, height, data }].
 * keys: only these (the ones the screens use); a file missing on disk is left out (the generator reports it).
 */
async function readResources(projectId, ctx, keys = null) {
  if (keys && keys.size === 0) return [];
  const r = await executeProcedure('MobileCode_ProjectResource_List_sp', [param.int('ProjectID', projectId)], ctx);
  const rows = (r.recordsets[0] || []).filter((x) => x.ResourceKey && x.ContentType === 'image/webp' && (!keys || keys.has(x.ResourceKey)));
  if (!rows.length) return [];
  const dir = await folder(projectId, ctx);
  const out = [];
  for (const x of rows) {
    try {
      out.push({ key: x.ResourceKey, category: x.Category, width: x.Width, height: x.Height, data: await fs.readFile(path.join(dir, path.basename(x.FileName))) });
    } catch {
      /* missing file: the generator says the picture is not in Project Resources */
    }
  }
  return out;
}

module.exports = { folder, readResources, rootDir, validFolder };
