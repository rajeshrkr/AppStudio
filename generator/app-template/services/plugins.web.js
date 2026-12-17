/**
 * Studio (Preview and component previews): every catalogue plugin, with browser versions of their methods
 * (services/plugins/<key>.web.js; phone-only features return a sample result marked simulated: true). The app uses
 * plugins.js, generated with only the plugins its screens call.
 */
import * as imagePicker from './plugins/imagePicker';
import * as documentPicker from './plugins/documentPicker';
import * as pdf from './plugins/pdf';
import * as gallery from './plugins/gallery';
import * as contacts from './plugins/contacts';
import * as biometrics from './plugins/biometrics';
import * as screenProtect from './plugins/screenProtect';
import * as deviceInfo from './plugins/deviceInfo';
import * as network from './plugins/network';
import * as clipboard from './plugins/clipboard';
import * as haptics from './plugins/haptics';
import * as keepAwake from './plugins/keepAwake';
import * as calendar from './plugins/calendar';
import * as speech from './plugins/speech';

export const PLUGIN_ADAPTERS = { imagePicker, documentPicker, pdf, gallery, contacts, biometrics, screenProtect, deviceInfo, network, clipboard, haptics, keepAwake, calendar, speech };

export async function callPlugin(plugin, method, inputs) {
  const adapter = PLUGIN_ADAPTERS[plugin];
  if (!adapter || typeof adapter[method] !== 'function') throw new Error(`The plugin "${plugin}" is not available in the Studio.`);
  return adapter[method](inputs || {});
}
