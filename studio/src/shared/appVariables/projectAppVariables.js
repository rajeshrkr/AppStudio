import { useSyncExternalStore } from 'react';
import { normalizeAppVariables } from '@app-template/services/appVariables';

/**
 * App variables of the project open in the designer or Preview (Increment 81). Loaded with the project's
 * device settings (usePreviewTheme) and read by the action editors, the formula checks and Preview.
 * `loaded` is false until the list arrives; formula checks then accept any app.<name>.
 */
let current = { projectId: null, loaded: false, list: [] };
const listeners = new Set();

export function setProjectAppVariables(projectId, list) {
  current = { projectId: projectId == null ? null : String(projectId), loaded: true, list: normalizeAppVariables(list) };
  listeners.forEach((l) => l());
}

export const projectAppVariables = () => current;

/** Names for formula checks, or undefined while the list is not loaded. */
export const appVariableNames = () => (current.loaded ? new Set(current.list.map((v) => v.name)) : undefined);

export function useProjectAppVariables() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
