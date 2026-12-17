import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';
import { getSessionToken } from './appSession';
import { loadQueue, saveQueue } from './appLogStore';

/**
 * App log: errors that never reach the Studio server, sent to it later with this app's project ID.
 *   network / timeout  a call could not reach the server (offline, server down, no answer in time)
 *   crash              a JavaScript error nobody handled
 *   screen-error       a screen could not be drawn
 * Calls that do reach the server are logged there already (App Monitor), in Direct SP and Generic API mode alike.
 *
 * Never recorded: what was typed into fields, parameter values, tokens or passwords. Only the kind of error, its
 * message, the screen, the call's path and a reference the user can read out (the "Ref" in the error message).
 * The app never waits for this: entries are kept in a small file and sent in the background; if the server cannot be
 * reached they are sent later (at most 200 entries, 7 days).
 */
const extra = (Constants.expoConfig && Constants.expoConfig.extra) || {};
const environment = process.env.EXPO_PUBLIC_APP_ENV || extra.environment || 'development';
const projectId = Number(extra.mobileCode?.projectId);
const appVersion = String(extra.mobileCode?.projectVersion || '');
const packageName = String(Constants.expoConfig?.android?.package || '');
const urlOf = (value) => (typeof value === 'string' ? value : '');
const serverUrl = (process.env.EXPO_PUBLIC_GATEWAY_BASE_URL || urlOf((extra.gatewayBaseUrls || {})[environment])).replace(/\/+$/, '');

const MAX_ENTRIES = 200;
const MAX_AGE_MS = 7 * 86400000;
const BATCH = 50;
const TYPES = ['network', 'timeout', 'crash', 'screen-error'];
const enabled = Platform.OS !== 'web' && Number.isSafeInteger(projectId) && projectId > 0 && Boolean(serverUrl);

let queue = null; // loaded from the file on first use
let currentScreen = '';
let sending = false;
let timer = null;
let retryMs = 30000;

/** Short reference shown to the user and stored with the entry, e.g. "A1B2C3D4". */
export function newReference() {
  return Math.random().toString(16).slice(2, 10).toUpperCase().padEnd(8, '0');
}

/** The screen the user is on (set by the app's root layout). */
export function setLogScreen(name) {
  currentScreen = String(name || '').slice(0, 120);
}

async function ready() {
  if (!queue) queue = await loadQueue();
  const oldest = Date.now() - MAX_AGE_MS;
  queue = queue.filter((e) => e && Date.parse(e.at) > oldest).slice(-MAX_ENTRIES);
  return queue;
}

/**
 * Records one error. Returns its reference (to show in the message), or '' when logging is off.
 * entry: { type, message, path?, durationMs?, reference? }
 */
export function logAppError(entry) {
  if (!enabled || !entry) return '';
  const reference = String(entry.reference || newReference()).slice(0, 36);
  const item = {
    id: reference,
    at: new Date().toISOString(),
    type: TYPES.includes(entry.type) ? entry.type : 'crash',
    screen: currentScreen,
    message: String(entry.message || '').replace(/\s+/g, ' ').slice(0, 300),
    path: String(entry.path || '').split('?')[0].slice(0, 200),
    durationMs: Math.max(0, Math.round(Number(entry.durationMs) || 0)),
  };
  ready()
    .then((list) => {
      list.push(item);
      if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES);
      return saveQueue(list);
    })
    .then(() => schedule(3000))
    .catch(() => {});
  return reference;
}

function schedule(ms) {
  if (!enabled || timer) return;
  timer = setTimeout(() => {
    timer = null;
    flushAppLog();
  }, ms);
}

/** Sends waiting entries to the Studio server. Safe to call any time; never throws. */
export async function flushAppLog() {
  if (!enabled || sending) return;
  sending = true;
  try {
    const list = await ready();
    while (list.length) {
      const batch = list.slice(0, BATCH);
      const token = await getSessionToken().catch(() => null);
      const controller = new AbortController();
      const stop = setTimeout(() => controller.abort(), 15000);
      let response;
      try {
        response = await fetch(`${serverUrl}/api/app/${projectId}/logs`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { 'X-App-Session': token } : {}) },
          body: JSON.stringify({ environment, appVersion, packageName, platform: Platform.OS, entries: batch }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(stop);
      }
      // Too many requests or a server problem: keep the entries and try again later.
      if (response.status === 429 || response.status >= 500) throw new Error('later');
      // Accepted, or refused for good (e.g. the project is inactive): either way these entries are done.
      list.splice(0, batch.length);
      await saveQueue(list);
    }
    retryMs = 30000;
  } catch {
    schedule(retryMs);
    retryMs = Math.min(retryMs * 2, 10 * 60000);
  } finally {
    sending = false;
  }
}

/**
 * Starts the app log once, from the root layout: sends what is waiting, again whenever the app comes back to the
 * foreground, and records JavaScript errors nobody handled (the app's normal error handling still runs).
 */
let started = false;
export function startAppLog() {
  if (!enabled || started) return;
  started = true;
  flushAppLog();
  AppState.addEventListener('change', (state) => {
    if (state === 'active') flushAppLog();
  });
  const errorUtils = globalThis.ErrorUtils;
  if (errorUtils && errorUtils.getGlobalHandler && errorUtils.setGlobalHandler) {
    const previous = errorUtils.getGlobalHandler();
    errorUtils.setGlobalHandler((error, isFatal) => {
      try {
        logAppError({ type: 'crash', message: `${isFatal ? 'Fatal: ' : ''}${error?.name || 'Error'}: ${error?.message || error}` });
      } catch {
        /* never block the app's own error handling */
      }
      if (previous) previous(error, isFatal);
    });
  }
}
