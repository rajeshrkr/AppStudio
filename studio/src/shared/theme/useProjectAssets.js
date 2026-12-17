import { useEffect, useState } from 'react';
import { http, readSession } from '../api/httpClient';
import { setResourceUrls } from '@app-template/services/resources';

const cache = new Map(); // projectId -> { items, urls }

/** Reads one asset file (signed in) into a browser URL. */
async function fileUrl(projectId, item) {
  const token = readSession()?.token;
  const res = await fetch(`/api/projects/${projectId}/resources/${item.ResourceID}/file`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) return null;
  return URL.createObjectURL(await res.blob());
}

/** Loads the project's assets and registers them for the app components (designer canvas, Preview, pickers). */
export async function loadProjectAssets(projectId, { reload = false } = {}) {
  if (!projectId) return { items: [], urls: {} };
  if (!reload && cache.has(projectId)) {
    setResourceUrls(cache.get(projectId).urls);
    return cache.get(projectId);
  }
  const data = await http.get(`/projects/${projectId}/resources`);
  const items = data.items || [];
  const previous = cache.get(projectId);
  const urls = {};
  await Promise.all(
    items
      .filter((x) => x.ResourceKey)
      .map(async (x) => {
        const url = await fileUrl(projectId, x).catch(() => null);
        if (url) urls[x.ResourceKey] = url;
      }),
  );
  if (previous) Object.values(previous.urls).forEach((u) => URL.revokeObjectURL(u));
  const entry = { items, urls, rules: data.rules || {} };
  cache.set(projectId, entry);
  setResourceUrls(urls);
  return entry;
}

/**
 * The project's assets (Project Resources) for a page: { items, urls, rules, loading, error, reload }. Registering them
 * lets Image components and screen backgrounds that name an asset ("resource:<key>") show it in the Studio.
 */
export function useProjectAssets(projectId) {
  const [state, setState] = useState(() => ({ ...(cache.get(projectId) || { items: [], urls: {}, rules: {} }), loading: !cache.has(projectId), error: '' }));
  const load = async (reload) => {
    try {
      const entry = await loadProjectAssets(projectId, { reload });
      setState({ ...entry, loading: false, error: '' });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  };
  useEffect(() => {
    if (projectId) load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);
  return { ...state, reload: () => load(true) };
}
