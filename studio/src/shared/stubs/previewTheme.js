import { buildTheme } from '@app-template/services/appTheme';

/**
 * Studio: theme tokens for the canvas and Preview, from the App Theme of the project being viewed.
 * Components read the theme once when they load, so a different project's theme is applied by reloading the page
 * (see shared/theme/previewThemeSync.js). Stored per browser tab in sessionStorage.
 */
export const PREVIEW_THEME_KEY = 'rnlcs.previewTheme';

function stored() {
  try {
    const raw = window.sessionStorage.getItem(PREVIEW_THEME_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const saved = stored();
export const theme = buildTheme(saved ? saved.appTheme : null, saved ? saved.primary : undefined);
export const loadedThemeKey = saved ? saved.key : '';

export const fs = (size) => Math.round(size * theme.fontScale);
