'use strict';
/** Plugins a project turned on (Data > Plugins), for the export: [{ key, settings }]. */
const { pluginCatalog } = require('rnlcs-generator');
const { executeProcedure, param } = require('../../shared/db/procedureClient');

const parse = (text) => {
  try {
    const v = text ? JSON.parse(text) : {};
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};

async function enabledPlugins(projectId, ctx) {
  const r = await executeProcedure('MobileCode_ProjectPlugin_List_sp', [param.int('ProjectID', projectId)], ctx);
  return (r.recordsets[0] || []).filter((x) => x.IsEnabled && pluginCatalog.PLUGIN_KEYS.includes(x.PluginKey)).map((x) => ({ key: x.PluginKey, settings: parse(x.SettingsJson) }));
}

module.exports = { enabledPlugins, parse };
