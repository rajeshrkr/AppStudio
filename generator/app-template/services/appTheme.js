/**
 * App Theme (Increment 79): the Project Manager's look for the whole generated app - colours, font size, corner
 * radius, density, button / input / title bar style. Stored with the project's device settings ("appTheme").
 * Pure, without imports: shared by the backend (rules), the Studio (settings, Preview, canvas) and the generator,
 * which writes the resulting tokens into theme/theme.js of every exported app.
 */
const HEX = /^#[0-9a-fA-F]{6}$/;
export const COLOR_KEYS = ['primary', 'secondary', 'background', 'surface', 'text', 'heading', 'muted', 'border', 'danger', 'success', 'warning'];
export const FONT_SCALES = { small: 0.92, normal: 1, large: 1.1, xlarge: 1.2 };
export const DENSITIES = {
  compact: { xs: 3, sm: 6, md: 10, lg: 16 },
  comfortable: { xs: 4, sm: 8, md: 12, lg: 20 },
  spacious: { xs: 6, sm: 10, md: 16, lg: 26 },
};
export const BUTTON_SHAPES = ['rounded', 'pill', 'square'];
export const BUTTON_STYLES = ['filled', 'outline'];
export const INPUT_STYLES = ['outlined', 'filled', 'underline'];
export const HEADER_STYLES = ['primary', 'surface'];

const base = {
  secondary: '#5c6f8a',
  background: '#f3f6fb',
  surface: '#ffffff',
  text: '#1b2a41',
  heading: '#0f2547',
  muted: '#6b7a90',
  border: '#dbe4f0',
  danger: '#d6334a',
  success: '#1e8e4f',
  warning: '#c77700',
};

/** Ready-made looks; the PM can start from one and change any value. */
export const THEME_PRESETS = {
  corporateBlue: { label: 'Corporate Blue', colors: { ...base, primary: '#1a5fd0' } },
  emerald: { label: 'Emerald', colors: { ...base, primary: '#0f8a5f', secondary: '#4f6b60', background: '#f2f8f5', border: '#d5e6dd' } },
  crimson: { label: 'Crimson Retail', colors: { ...base, primary: '#d63c4b', secondary: '#555555', background: '#fff6f7', border: '#f0d9dc', heading: '#2a1215' } },
  violet: { label: 'Violet', colors: { ...base, primary: '#6a4cff', secondary: '#42a5f5', background: '#f5f4ff', border: '#e1ddfb' } },
  sunset: { label: 'Sunset Orange', colors: { ...base, primary: '#e8630a', secondary: '#7a5c3e', background: '#fff8f2', border: '#f3dfcd' } },
  midnight: {
    label: 'Midnight (dark)',
    colors: { primary: '#4c8dff', secondary: '#8ea3c0', background: '#0f1726', surface: '#18233a', text: '#e6ecf5', heading: '#ffffff', muted: '#93a3bb', border: '#2a3a57', danger: '#ff5c6c', success: '#3ccf8e', warning: '#ffb547' },
  },
};

export const DEFAULT_APP_THEME = Object.freeze({
  preset: 'corporateBlue',
  colors: THEME_PRESETS.corporateBlue.colors,
  fontSize: 'normal',
  radius: 8,
  density: 'comfortable',
  buttonShape: 'rounded',
  buttonStyle: 'filled',
  inputStyle: 'outlined',
  headerStyle: 'primary',
  centerTitle: false,
});

const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);

/** A complete theme with defaults; unknown values dropped. fallbackPrimary = the project's legacy Theme primary colour. */
export function normalizeAppTheme(value, fallbackPrimary) {
  const t = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const preset = THEME_PRESETS[t.preset] ? t.preset : t.preset === 'custom' ? 'custom' : 'corporateBlue';
  const presetColors = (THEME_PRESETS[preset] || THEME_PRESETS.corporateBlue).colors;
  const given = t.colors && typeof t.colors === 'object' ? t.colors : {};
  const colors = Object.fromEntries(COLOR_KEYS.map((k) => [k, HEX.test(given[k] || '') ? given[k].toLowerCase() : presetColors[k]]));
  if (!HEX.test(given.primary || '') && !value && HEX.test(fallbackPrimary || '')) colors.primary = fallbackPrimary.toLowerCase();
  const radius = Number(t.radius);
  return {
    preset,
    colors,
    fontSize: pick(t.fontSize, Object.keys(FONT_SCALES), 'normal'),
    radius: Number.isFinite(radius) ? Math.min(24, Math.max(0, Math.round(radius))) : 8,
    density: pick(t.density, Object.keys(DENSITIES), 'comfortable'),
    buttonShape: pick(t.buttonShape, BUTTON_SHAPES, 'rounded'),
    buttonStyle: pick(t.buttonStyle, BUTTON_STYLES, 'filled'),
    inputStyle: pick(t.inputStyle, INPUT_STYLES, 'outlined'),
    headerStyle: pick(t.headerStyle, HEADER_STYLES, 'primary'),
    centerTitle: t.centerTitle === true,
  };
}

/** Rule messages: [{ field, message }] (empty = valid). */
export function appThemeErrors(value) {
  if (value === undefined || value === null) return [];
  if (typeof value !== 'object' || Array.isArray(value)) return [{ field: '/appTheme', message: 'The app theme must be an object.' }];
  const out = [];
  const err = (field, message) => out.push({ field: `/appTheme${field}`, message });
  Object.entries(value.colors || {}).forEach(([k, v]) => {
    if (!COLOR_KEYS.includes(k)) err(`/colors/${k}`, `Unknown theme colour "${k}".`);
    else if (!HEX.test(v || '')) err(`/colors/${k}`, 'Use a #RRGGBB colour.');
  });
  if (value.radius !== undefined && !(Number(value.radius) >= 0 && Number(value.radius) <= 24)) err('/radius', 'Corner radius must be between 0 and 24.');
  const lists = { fontSize: Object.keys(FONT_SCALES), density: Object.keys(DENSITIES), buttonShape: BUTTON_SHAPES, buttonStyle: BUTTON_STYLES, inputStyle: INPUT_STYLES, headerStyle: HEADER_STYLES };
  Object.entries(lists).forEach(([k, list]) => {
    if (value[k] !== undefined && !list.includes(value[k])) err(`/${k}`, `${k} must be one of ${list.join(', ')}.`);
  });
  const c = normalizeAppTheme(value).colors;
  if (contrast(c.text, c.surface) < 3) err('/colors/text', 'Text is hard to read on the surface colour; choose more contrast.');
  return out;
}

/** Mixes a colour with white (ratio 0..1 of white). */
export function mixWithWhite(hex, ratio) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift) => Math.round(((n >> shift) & 255) + (255 - ((n >> shift) & 255)) * ratio);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/** WCAG contrast ratio of two colours. */
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Readable text colour on a background: white or dark. */
export const textOn = (hex) => (contrast('#ffffff', hex) >= 3 ? '#ffffff' : '#1b2a41');

/** The theme tokens used by every component (theme/theme.js). */
export function buildTheme(value, fallbackPrimary) {
  const t = normalizeAppTheme(value, fallbackPrimary);
  const c = t.colors;
  const dark = luminance(c.background) < 0.2;
  const headerBg = t.headerStyle === 'surface' ? c.surface : c.primary;
  return {
    colors: {
      ...c,
      onPrimary: textOn(c.primary),
      primarySoft: dark ? c.surface : mixWithWhite(c.primary, 0.88),
      altRow: dark ? c.surface : mixWithWhite(c.border, 0.6),
      dangerSoft: dark ? c.surface : mixWithWhite(c.danger, 0.9),
    },
    spacing: { ...DENSITIES[t.density] },
    radius: t.radius,
    fontScale: FONT_SCALES[t.fontSize],
    button: { radius: t.buttonShape === 'pill' ? 999 : t.buttonShape === 'square' ? 0 : t.radius, style: t.buttonStyle },
    input: { style: t.inputStyle, radius: t.inputStyle === 'underline' ? 0 : t.radius },
    header: { background: headerBg, text: t.headerStyle === 'surface' ? c.heading : textOn(c.primary), centerTitle: t.centerTitle, statusBar: textOn(headerBg) === '#ffffff' ? 'light' : 'dark' },
    dark,
  };
}
