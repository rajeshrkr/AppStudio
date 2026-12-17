import * as SecureStore from '../../../shared/stubs/expoSecureStore.js';
import { clearDataPatches, resetTargets, validateFields } from '@app-template/services/validation';
import { confirmMessage, showMessage } from '@app-template/services/messages';
import { clearPreviewUser } from './previewDataSources';
import { callPlugin } from '@app-template/services/plugins';

/**
 * Connects the action steps (services/actions.js) to one generated screen: its Zustand store,
 * data sources, navigation and messages. The Studio's browser preview provides the same interface.
 *
 * options: { store (Zustand hook), dataSources ({ id: fn(ctx) -> Promise<boolean> }), names ({ componentName: id }),
 *            rules (fieldRules of the screen), router (Expo Router), appState (app variables shared by the preview's screens) }
 */
export function createScreenHost({ store, dataSources = {}, names = {}, rules = [], clearables = [], router, navigation, appState }) {
  const state = () => store.getState();
  const initialComponents = structuredClone(state().components);
  const read = (id, property) => {
    const component = state().components[id];
    return component ? component[property] : undefined;
  };
  return {
    read,
    idOf: (name) => names[name] || null,
    readByName: (name, property) => (names[name] ? read(names[name], property) : undefined),
    setComponentProp: (id, property, value) => state().setComponentProp(id, property, value),
    // App variables (Increment 81) have ids "app_<name>" and are shared by all screens.
    getVariable: (id) => (String(id).startsWith('app_') ? appState?.getState().values[String(id).slice(4)] : state().variables[id]),
    setVariable: (id, value) => {
      if (!String(id).startsWith('app_')) return state().setVariable(id, value);
      if (!appState) throw new Error('App variables are not available here.');
      return appState.getState().setValue(String(id).slice(4), value);
    },
    validate(containerId) {
      const result = validateFields(rules, containerId, read);
      const st = state();
      Object.entries(result.fieldErrors).forEach(([id, message]) => st.setComponentProp(id, 'error', message));
      Object.entries(result.cellErrors).forEach(([id, errors]) => st.setComponentProp(id, 'cellErrors', errors));
      return result.valid;
    },
    /** Reset form step: empties the fields (and their messages) inside containerId, or on the whole screen. */
    resetFields(containerId) {
      const st = state();
      resetTargets(rules, containerId).forEach(({ id, value }) => {
        st.setComponentProp(id, 'value', Array.isArray(value) ? [] : value);
        st.setComponentProp(id, 'error', null);
      });
    },
    clearData(args = {}) {
      const patches = clearDataPatches(clearables, args, initialComponents);
      const st = state();
      patches.forEach(({ id, patch }) => {
        if (typeof st.setComponentProps === 'function') st.setComponentProps(id, patch);
        else Object.entries(patch).forEach(([key, value]) => st.setComponentProp(id, key, value));
      });
    },
    async callDataSource(id, ctx) {
      const fn = dataSources[id];
      if (!fn) throw new Error(`Data source ${id} is not part of this screen.`);
      return fn(ctx);
    },
    navigate: (routeName, params = {}, mode = 'push') => {
      if (!routeName || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(routeName)) throw new Error('Invalid screen route.');
      const destination = { pathname: `/${routeName}`, params };
      if (mode === 'push') router.push(destination);
      else if (mode === 'replace') router.replace(destination);
      else if (mode === 'reset') {
        if (router && typeof router.reset === 'function') router.reset(destination);
        else if (router && typeof router.replace === 'function') router.replace(destination);
        else throw new Error('Navigation stack reset is unavailable.');
      }
      else throw new Error(`Unsupported navigation mode: ${mode}`);
    },
    back: (result = null) => {
      if (result && Object.keys(result).length && navigation) {
        const state = navigation?.getState?.();
        const previous = state?.routes?.[state.index - 1];
        if (!previous) throw new Error('No previous screen is available to receive a result.');
        navigation.dispatch?.({ type: 'PREVIEW_SET_PARAMS', params: { ...previous.params, ...result }, source: previous.key });
      }
      if (router.canGoBack()) router.back();
      else router.replace('/');
    },
    async saveSession(token, userCode) {
      if (typeof token !== 'string' || !token.trim()) throw new Error('Login API did not provide a valid session token.');
      await SecureStore.setItemAsync('rnlcs_session_token', token);
      if (userCode) await SecureStore.setItemAsync('rnlcs_user_code', String(userCode));
    },
    // Call plugin step: browser versions of the plugins (file chooser for Image Picker).
    async callPlugin(plugin, method, inputs) {
      this.trace?.({ kind: 'log', message: `Plugin ${plugin}.${method}` });
      return callPlugin(plugin, method, inputs);
    },
    // Open link step: web pages, WhatsApp and maps open in a new tab; the dialer, SMS and mail only exist on the
    // phone, so Preview says what the app would open.
    async openUrl(url) {
      if (/^https:\/\//i.test(url) || /^http:\/\//i.test(url)) {
        this.trace?.({ kind: 'log', message: `Opened ${url} in a new tab.` });
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      this.trace?.({ kind: 'log', message: `On the phone this opens ${url}.` });
      await showMessage({ kind: 'toast', message: `On the phone this opens ${url.split('?')[0]}` });
    },
    async clearSession() {
      clearPreviewUser(); // App sign-in: the Preview user signs out too
      await SecureStore.deleteItemAsync('rnlcs_session_token');
      await SecureStore.deleteItemAsync('rnlcs_user_code');
      appState?.getState().reset(); // sign out: app variables start again
    },
    // Location & Tracking (Increment 76). GPS tracking and the geofence run on the phone; Preview records the
    // trip steps and reads the browser's location.
    async startTrip(tripId) {
      this.trace?.({ kind: 'log', message: `Trip started${tripId ? ` (${tripId})` : ''}. GPS points are collected on the phone, not in Preview.` });
    },
    async stopTrip() {
      this.trace?.({ kind: 'log', message: 'Trip stopped. On the phone, the remaining GPS points are sent now.' });
    },
    async checkLocation({ requireInside } = {}) {
      const geo = typeof navigator !== 'undefined' ? navigator.geolocation : null;
      if (!geo) return { ok: false, reason: 'This browser cannot read the location.' };
      const result = await new Promise((resolve) => {
        geo.getCurrentPosition(
          (p) => resolve({ ok: true, latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, siteName: null }),
          (e) => resolve({ ok: false, reason: e.code === 1 ? 'Location permission is off. Allow location for this site to continue.' : 'Your location could not be read.' }),
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
        );
      });
      if (result.ok && requireInside) this.trace?.({ kind: 'log', message: 'Location read. The approved-area (geofence) check runs on the phone; Preview treats it as inside.' });
      return result;
    },
    showMessage,
    confirm: confirmMessage,
    runScript: (script, app) => script(app),
  };
}
