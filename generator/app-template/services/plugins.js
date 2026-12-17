/**
 * Plugins the app calls ("Call plugin" steps). The generator writes this file with only the plugins the screens use,
 * e.g. import * as imagePicker from './plugins/imagePicker'; the Studio uses plugins.web.js.
 */
export const PLUGIN_ADAPTERS = {};

export async function callPlugin(plugin, method, inputs) {
  const adapter = PLUGIN_ADAPTERS[plugin];
  if (!adapter || typeof adapter[method] !== 'function') throw new Error(`The plugin "${plugin}" is not part of this app.`);
  return adapter[method](inputs || {});
}
