import * as SecureStore from 'expo-secure-store';
import { Linking } from 'react-native';
import { clearDataPatches, resetTargets, validateFields } from './validation';
import { confirmMessage, showMessage } from './messages';
import { locationService } from './locationBridge';
import { useAppState } from './appState';
import { appLogout } from './apiClient';
import { nameResolver } from './nameIds';
import { callPlugin } from './plugins';

const NO_LOCATION = 'Location is not enabled for this app (Project > Location & Tracking).';

/**
 * Connects the action steps (services/actions.js) to one generated screen: its Zustand store,
 * data sources, navigation and messages. The Studio's browser preview provides the same interface.
 *
 * options: { store (createScreenStore), dataSources ({ name: fn(ctx) -> Promise<boolean> }),
 *            dataSourceIds ({ designId: name }), names ({ componentName: designId }),
 *            rules (fieldRules of the screen), clearables, router (Expo Router), navigation }
 *
 * Generated steps name components and data calls ("seatPicker", "showSeats"); the Studio preview uses design ids
 * ("cmp_stmap001", "bnd_stseat01"). Both are accepted: names are turned into ids here.
 */
export function createScreenHost({ store, dataSources = {}, dataSourceIds = {}, names = {}, rules = [], clearables = [], router, navigation }) {
  const state = () => store.getState();
  const initialComponents = structuredClone(state().components);
  const { toId, toIds } = nameResolver(names, dataSourceIds);
  const read = (id, property) => {
    const component = state().components[toId(id)];
    return component ? component[property] : undefined;
  };
  return {
    read,
    idOf: (name) => names[name] || null,
    readByName: (name, property) => (names[name] ? read(names[name], property) : undefined),
    setComponentProp: (id, property, value) => state().setComponentProp(toId(id), property, value),
    // App variables (Increment 81) have ids "app_<name>" and are shared by all screens.
    getVariable: (id) => (String(id).startsWith('app_') ? useAppState.getState().values[String(id).slice(4)] : state().variables[id]),
    setVariable: (id, value) => (String(id).startsWith('app_') ? useAppState.getState().setValue(String(id).slice(4), value) : state().setVariable(id, value)),
    validate(containerId) {
      const result = validateFields(rules, toId(containerId), read);
      const st = state();
      Object.entries(result.fieldErrors).forEach(([id, message]) => st.setComponentProp(id, 'error', message));
      Object.entries(result.cellErrors).forEach(([id, errors]) => st.setComponentProp(id, 'cellErrors', errors));
      return result.valid;
    },
    /** Reset form step: empties the fields (and their messages) inside containerId, or on the whole screen. */
    resetFields(containerId) {
      const st = state();
      resetTargets(rules, toId(containerId)).forEach(({ id, value }) => {
        st.setComponentProp(id, 'value', Array.isArray(value) ? [] : value);
        st.setComponentProp(id, 'error', null);
      });
    },
    clearData(args = {}) {
      const patches = clearDataPatches(clearables, toIds(args), initialComponents);
      const st = state();
      patches.forEach(({ id, patch }) => {
        if (typeof st.setComponentProps === 'function') st.setComponentProps(id, patch);
        else Object.entries(patch).forEach(([key, value]) => st.setComponentProp(id, key, value));
      });
    },
    async callDataSource(nameOrId, ctx) {
      const fn = dataSources[nameOrId] || dataSources[dataSourceIds[nameOrId]]; // by name, or by design id
      if (!fn) throw new Error(`Data call ${nameOrId} is not part of this screen.`);
      return fn(ctx);
    },
    navigate: (routeName, params = {}, mode = 'push') => {
      if (!routeName || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(routeName)) throw new Error('Invalid screen route.');
      const destination = { pathname: `/${routeName}`, params };
      if (mode === 'push') router.push(destination);
      else if (mode === 'replace') router.replace(destination);
      else if (mode === 'reset') {
        if (!navigation || typeof navigation.reset !== 'function') {
          throw new Error('Navigation stack reset is unavailable.');
        }
        const state = navigation.getState();
        if (!state?.routeNames?.includes(routeName)) throw new Error(`Screen "${routeName}" is not in the navigation stack.`);
        // The navigation object of Expo Router (no separate @react-navigation package needed).
        navigation.reset({ index: 0, routes: [{ name: routeName, params }] });
      }
      else throw new Error(`Unsupported navigation mode: ${mode}`);
    },
    back: (result = null) => {
      if (result && Object.keys(result).length) {
        const state = navigation?.getState?.();
        const previous = state?.routes?.[state.index - 1];
        if (!previous) throw new Error('No previous screen is available to receive a result.');
        // "Set params" on the previous screen (the same action object React Navigation's CommonActions.setParams makes).
        navigation.dispatch({ type: 'SET_PARAMS', payload: { params: { ...previous.params, ...result } }, source: previous.key, target: state.key });
      }
      if (router.canGoBack()) router.back();
      else router.replace('/');
    },
    async saveSession(token, userCode) {
      if (typeof token !== 'string' || !token.trim()) throw new Error('Login API did not provide a valid session token.');
      await SecureStore.setItemAsync('rnlcs_session_token', token);
      if (userCode) await SecureStore.setItemAsync('rnlcs_user_code', String(userCode));
      // Location & Tracking: load the user's geofence sites; "Always" tracking starts at sign-in.
      if (locationService()) await locationService().signedIn({ token, userCode: userCode ? String(userCode) : null });
    },
    // Call plugin step: the generated services/plugins.js holds only the plugins the app's screens call.
    callPlugin: (plugin, method, inputs) => callPlugin(plugin, method, inputs),
    // Open link step: the dialer, WhatsApp, SMS, mail app, browser or maps.
    async openUrl(url) {
      try {
        await Linking.openURL(url);
      } catch {
        throw new Error(url.startsWith('https://wa.me/') ? 'WhatsApp could not be opened.' : url.startsWith('upi://') ? 'No UPI app (GPay, PhonePe, Paytm, BHIM) is installed on this phone.' : 'The phone could not open this link.');
      }
    },
    async clearSession() {
      if (locationService()) await locationService().signedOut();
      await appLogout(); // ends the app session on the server too
      await SecureStore.deleteItemAsync('rnlcs_session_token');
      await SecureStore.deleteItemAsync('rnlcs_user_code');
      useAppState.getState().reset(); // sign out: app variables start again
    },
    async startTrip(tripId) {
      if (!locationService()) throw new Error(NO_LOCATION);
      await locationService().startTrip(tripId);
    },
    async stopTrip() {
      if (!locationService()) throw new Error(NO_LOCATION);
      await locationService().stopTrip();
    },
    async checkLocation(options) {
      if (!locationService()) throw new Error(NO_LOCATION);
      return locationService().checkLocation(options);
    },
    showMessage,
    confirm: confirmMessage,
    runScript: (script, app) => script(app),
  };
}
