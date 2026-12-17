import { useSyncExternalStore } from 'react';

/**
 * Studio (designer canvas, Preview, component previews): project assets shown from the Studio server. The Studio loads
 * the project's assets (signed in) and registers a browser URL per key with setResourceUrls; components re-render when
 * they arrive. The generated app uses services/resources.js (packaged files) instead.
 */
let urls = {};
let version = 0;
const listeners = new Set();

export function setResourceUrls(map) {
  urls = { ...(map || {}) };
  version += 1;
  listeners.forEach((l) => l());
}

export const resourceUrl = (key) => urls[key] || null;

export function resourceSource(key) {
  const url = urls[key];
  return url ? { uri: url } : null;
}

export function useResourceVersion() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
    () => version,
  );
}
