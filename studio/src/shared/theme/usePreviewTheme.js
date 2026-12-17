import { useEffect } from 'react';
import { http } from '../api/httpClient';
import { PREVIEW_THEME_KEY, loadedThemeKey } from '../stubs/previewTheme';
import { setProjectAppVariables } from '../appVariables/projectAppVariables';
import { loadProjectAssets } from './useProjectAssets';

/**
 * Designer canvas and Preview show the project's App Theme (Increment 79). App components read their theme once
 * when they load, so when the viewed project's theme differs from the loaded one it is saved for this browser tab
 * and the page reloads once. Without browser storage, the default theme is shown.
 */
export function usePreviewTheme(projectId) {
  // Project assets (pictures named "resource:<key>") are shown on the canvas and in Preview too.
  useEffect(() => {
    if (projectId) loadProjectAssets(projectId).catch(() => {});
  }, [projectId]);
  useEffect(() => {
    if (!projectId) return undefined;
    let active = true;
    Promise.all([http.get(`/projects/${projectId}`).catch(() => null), http.get(`/projects/${projectId}/device-permissions`).catch(() => null)]).then(
      ([project, device]) => {
        if (!active) return;
        // App variables (Increment 81) come with the same settings.
        if (device) setProjectAppVariables(projectId, device?.settings?.appVariables || []);
        const appTheme = device?.settings?.appTheme || null;
        const primary = project?.settings?.themePrimaryColor || null;
        const key = JSON.stringify({ appTheme, primary });
        if (key === loadedThemeKey || (!loadedThemeKey && !appTheme && !primary)) return;
        try {
          window.sessionStorage.setItem(PREVIEW_THEME_KEY, JSON.stringify({ key, appTheme, primary }));
          if (window.sessionStorage.getItem(PREVIEW_THEME_KEY)) window.location.reload();
        } catch {
          // No storage (private mode): keep the default theme.
        }
      },
    );
    return () => {
      active = false;
    };
  }, [projectId]);
}

/** After the PM saves a theme: the next canvas / Preview visit loads it. */
export function rememberPreviewTheme(appTheme, primary) {
  try {
    window.sessionStorage.setItem(PREVIEW_THEME_KEY, JSON.stringify({ key: JSON.stringify({ appTheme, primary: primary || null }), appTheme, primary: primary || null }));
  } catch {
    // ignore
  }
}
