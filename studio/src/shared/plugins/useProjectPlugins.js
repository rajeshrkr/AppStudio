import { useCallback, useEffect, useState } from 'react';
import { http } from '../api/httpClient';

/** Data > Plugins of a project: [{ key, label, enabled, settings, methods, usedBy, ... }], shared by the page and steps. */
const cache = new Map();
const listeners = new Set();

export async function loadProjectPlugins(projectId, { force = false } = {}) {
  if (!projectId) return [];
  if (!force && cache.has(projectId)) return cache.get(projectId);
  const data = await http.get(`/projects/${projectId}/plugins`);
  const items = Array.isArray(data?.items) ? data.items : [];
  cache.set(projectId, items);
  listeners.forEach((fn) => fn(projectId));
  return items;
}

/** Stores the server's answer after a change (PUT returns the whole list). */
export function setProjectPlugins(projectId, items) {
  cache.set(projectId, items);
  listeners.forEach((fn) => fn(projectId));
}

export function useProjectPlugins(projectId) {
  const [items, setItems] = useState(() => cache.get(projectId) || []);
  const [loading, setLoading] = useState(!cache.has(projectId));
  const [error, setError] = useState('');
  const reload = useCallback(
    async (force = true) => {
      if (!projectId) return;
      setLoading(true);
      setError('');
      try {
        setItems(await loadProjectPlugins(projectId, { force }));
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    },
    [projectId],
  );
  useEffect(() => {
    reload(false);
    const fn = (id) => {
      if (String(id) === String(projectId)) setItems(cache.get(id) || []);
    };
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, [projectId, reload]);
  return { items, loading, error, reload };
}
