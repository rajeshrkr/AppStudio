import { buildTheme } from '../services/appTheme';

/**
 * Default theme tokens. The generator replaces this file in every exported project with the project's
 * App Theme (Project > Settings > App Theme); the Studio Preview and canvas load the previewed project's theme.
 */
export const theme = buildTheme(null);

/** Font size scaled by the theme's font size setting (Small / Normal / Large / Extra large). */
export const fs = (size) => Math.round(size * theme.fontScale);
