'use strict';
/**
 * /api/projects/:projectId/plugins - Plugins (Data > Plugins): device features from Expo packages that "Call plugin"
 * steps use. The list is fixed in the Studio (pluginCatalog.js); a project turns plugins on and sets their permission
 * messages. The export packages only the plugins the screens call (and refuses a call to a plugin that is off).
 *
 *   GET  /              every plugin: on/off, settings, the screens that call it        project members
 *   PUT  /:pluginKey    { enabled, settings }; turning off is refused while screens call it   Project Manager
 *
 * Database access through MobileCode_ProjectPlugin_List_sp / _Save_sp only.
 */
const express = require('express');
const { z } = require('zod');
const { pluginCatalog } = require('rnlcs-generator');
const { validate } = require('../../shared/middleware/validate');
const { projectAccess, managerOnly } = require('../../shared/security/projectAccess');
const { executeProcedure, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { AppError } = require('../../shared/errors/AppError');
const { parse } = require('./pluginStore');

const { PLUGINS, PLUGIN_KEYS, pluginUses } = pluginCatalog;
const router = express.Router({ mergeParams: true });
const base = z.object({ projectId: z.coerce.number().int().positive() });
const itemParams = base.extend({ pluginKey: z.enum(PLUGIN_KEYS) });

/** Screens calling each plugin: Map key -> [{ screen, method }]. */
async function usesByPlugin(projectId, ctx) {
  const { recordsets } = await executeProcedure('MobileCode_Project_GetExportDatasp', [param.int('ProjectID', projectId), param.int('ProjectVersionID', null)], ctx);
  const uses = new Map();
  (recordsets[1] || []).forEach((s) => {
    let design = null;
    try {
      design = s.DesignJson ? JSON.parse(s.DesignJson) : null;
    } catch {
      design = null;
    }
    pluginUses(design).forEach((u) => {
      const list = uses.get(u.plugin) || [];
      if (!list.some((x) => x.screen === s.ScreenName && x.method === u.method)) list.push({ screen: s.ScreenName, method: u.method });
      uses.set(u.plugin, list);
    });
  });
  return uses;
}


/** The catalogue merged with the project's rows. */
function view(rows, uses) {
  const byKey = new Map(rows.map((r) => [r.PluginKey, r]));
  return PLUGIN_KEYS.map((key) => {
    const p = PLUGINS[key];
    const row = byKey.get(key);
    return {
      key,
      label: p.label,
      icon: p.icon,
      group: p.group || 'Plugins',
      description: p.description,
      docs: p.docs,
      packages: p.packages,
      settingFields: p.settings,
      methods: Object.entries(p.methods).map(([m, d]) => ({ key: m, label: d.label, help: d.help, outputs: d.outputs })),
      enabled: Boolean(row && row.IsEnabled),
      settings: row ? parse(row.SettingsJson) : {},
      updatedAt: row ? row.UpdatedAtUtc : null,
      updatedBy: row ? row.UpdatedByName : null,
      usedBy: uses.get(key) || [],
    };
  });
}

/** Only the plugin's own settings, as trimmed text within their length. */
function cleanSettings(key, given) {
  const out = {};
  PLUGINS[key].settings.forEach((s) => {
    const v = given && given[s.key];
    if (v === undefined || v === null || v === '') return;
    if (typeof v !== 'string') throw AppError.badRequest(`${s.label}: enter text.`);
    const t = v.trim();
    if (t.length > s.maxLength) throw AppError.badRequest(`${s.label}: at most ${s.maxLength} characters.`);
    if (/[<>{}]/.test(t)) throw AppError.badRequest(`${s.label}: < > { } are not allowed.`);
    if (t) out[s.key] = t;
  });
  return out;
}

router.get('/', projectAccess(), validate({ params: base }), async (req, res, next) => {
  try {
    const id = req.valid.params.projectId;
    const ctx = dbContext(req);
    const r = await executeProcedure('MobileCode_ProjectPlugin_List_sp', [param.int('ProjectID', id)], ctx);
    const uses = await usesByPlugin(id, ctx).catch(() => new Map());
    res.json({ items: view(r.recordsets[0] || [], uses) });
  } catch (e) {
    next(e);
  }
});

router.put(
  '/:pluginKey',
  managerOnly,
  projectAccess('manage'),
  validate({ params: itemParams, body: z.object({ enabled: z.boolean(), settings: z.record(z.string(), z.any()).optional() }) }),
  async (req, res, next) => {
    try {
      const { projectId: id, pluginKey } = req.valid.params;
      const { enabled, settings } = req.valid.body;
      const ctx = dbContext(req);
      const uses = await usesByPlugin(id, ctx);
      if (!enabled && (uses.get(pluginKey) || []).length) {
        const screens = [...new Set(uses.get(pluginKey).map((u) => u.screen))].join(', ');
        return res.status(409).json({ message: `${PLUGINS[pluginKey].label} is used by ${screens}. Remove those steps first.` });
      }
      const clean = cleanSettings(pluginKey, settings || {});
      const r = await executeProcedure(
        'MobileCode_ProjectPlugin_Save_sp',
        [
          param.int('ProjectID', id),
          param.nvarchar('PluginKey', pluginKey, 40),
          param.bit('IsEnabled', enabled),
          param.nvarchar('SettingsJson', Object.keys(clean).length ? JSON.stringify(clean) : null, 4000),
          param.int('UpdatedBy', req.user.userId),
          param.nvarchar('CorrelationID', ctx && ctx.correlationId ? String(ctx.correlationId).slice(0, 64) : null, 64),
        ],
        ctx,
      );
      res.json({ items: view(r.recordsets[0] || [], uses) });
    } catch (e) {
      next(e);
    }
  },
);

module.exports = router;
