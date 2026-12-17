/**
 * Screen appearance (Increment 77): screen.background and screen.hideHeader in Design JSON 1.2.
 * Pure helpers shared by the generated app (components/ScreenBackground.jsx), the Studio Preview, the designer
 * canvas and the validator (loaded into the generator without imports).
 *
 * screen.background = {
 *   color:            '#rrggbb'                       screen background colour
 *   gradientTo:       '#rrggbb'                       optional: gradient from `color` to this colour
 *   gradientDirection 'vertical' | 'horizontal' | 'diagonal'
 *   decoration:       'none' | 'circlesTop' | 'circlesBottom' | 'waveTop'   built-in shapes drawn behind the content
 *   decorationColor, decorationColor2: '#rrggbb'
 *   image:            'resource:bg_site' | 'https://...'   optional picture behind the content (a project asset)
 *   imageMode:        'cover' | 'contain' | 'stretch'
 *   imageOpacity:     0.1 .. 1
 * }
 */
export const DECORATIONS = ['none', 'circlesTop', 'circlesBottom', 'waveTop'];
export const GRADIENT_DIRECTIONS = ['vertical', 'horizontal', 'diagonal'];
export const IMAGE_MODES = ['cover', 'contain', 'stretch'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const HTTPS = /^https:\/\/[^\s"'<>]{1,490}$/;
const DATA_IMAGE = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/;
// Project asset (Project Resources), packaged with the app: shared/resourceRefs.js.
const RESOURCE = /^resource:([a-z][a-z0-9_]{0,59})$/;

/** Shapes of a decoration in a 360 x 240 box (scaled to the screen width), anchored at the top or bottom. */
export function decorationShapes(kind, color1 = '#64b5f6', color2 = '#7479ff') {
  switch (kind) {
    case 'circlesTop':
      return { anchor: 'top', circles: [{ cx: 300, cy: 15, r: 130, color: color2 }, { cx: 65, cy: -25, r: 100, color: color1 }], paths: [] };
    case 'circlesBottom':
      return { anchor: 'bottom', circles: [{ cx: 60, cy: 225, r: 130, color: color2 }, { cx: 295, cy: 265, r: 100, color: color1 }], paths: [] };
    case 'waveTop':
      return {
        anchor: 'top',
        circles: [],
        paths: [
          { d: 'M0 0H360V150C300 190 240 120 170 150C100 180 50 200 0 170Z', color: color2 },
          { d: 'M0 0H360V110C290 150 230 80 160 110C90 140 40 160 0 130Z', color: color1 },
        ],
      };
    default:
      return null;
  }
}

/** Gradient end points (0..1) for a direction. */
export function gradientVector(direction) {
  if (direction === 'horizontal') return { x1: 0, y1: 0, x2: 1, y2: 0 };
  if (direction === 'diagonal') return { x1: 0, y1: 0, x2: 1, y2: 1 };
  return { x1: 0, y1: 0, x2: 0, y2: 1 };
}

/** A complete, safe background ({ color, gradient, decoration, image }) or null when nothing is set. */
export function resolveBackground(bg) {
  if (!bg || typeof bg !== 'object') return null;
  const color = HEX.test(bg.color || '') ? bg.color : null;
  const gradient = color && HEX.test(bg.gradientTo || '') ? { from: color, to: bg.gradientTo, ...gradientVector(bg.gradientDirection) } : null;
  const decoration = DECORATIONS.includes(bg.decoration) && bg.decoration !== 'none' ? decorationShapes(bg.decoration, HEX.test(bg.decorationColor || '') ? bg.decorationColor : undefined, HEX.test(bg.decorationColor2 || '') ? bg.decorationColor2 : undefined) : null;
  const asset = RESOURCE.exec(bg.image || '');
  const image =
    asset || HTTPS.test(bg.image || '') || DATA_IMAGE.test(bg.image || '')
      ? { uri: asset ? null : bg.image, resourceKey: asset ? asset[1] : null, mode: IMAGE_MODES.includes(bg.imageMode) ? bg.imageMode : 'cover', opacity: Math.min(1, Math.max(0.1, Number(bg.imageOpacity) || 1)) }
      : null;
  return color || gradient || decoration || image ? { color, gradient, decoration, image } : null;
}

/** Validator messages for screen.background: [{ path, message }] (path relative to /screen/background). */
export function backgroundErrors(bg) {
  const out = [];
  if (bg === undefined || bg === null) return out;
  if (typeof bg !== 'object' || Array.isArray(bg)) return [{ path: '', message: 'background must be an object.' }];
  const known = ['color', 'gradientTo', 'gradientDirection', 'decoration', 'decorationColor', 'decorationColor2', 'image', 'imageMode', 'imageOpacity'];
  Object.keys(bg).forEach((k) => {
    if (!known.includes(k)) out.push({ path: `/${k}`, message: `Unknown background setting "${k}".` });
  });
  ['color', 'gradientTo', 'decorationColor', 'decorationColor2'].forEach((k) => {
    if (bg[k] !== undefined && bg[k] !== null && bg[k] !== '' && !HEX.test(bg[k])) out.push({ path: `/${k}`, message: 'Use a #RRGGBB colour.' });
  });
  if (bg.gradientTo && !HEX.test(bg.color || '')) out.push({ path: '/color', message: 'A gradient needs a background colour to start from.' });
  if (bg.gradientDirection !== undefined && !GRADIENT_DIRECTIONS.includes(bg.gradientDirection)) out.push({ path: '/gradientDirection', message: 'Direction must be vertical, horizontal or diagonal.' });
  if (bg.decoration !== undefined && !DECORATIONS.includes(bg.decoration)) out.push({ path: '/decoration', message: `Decoration must be one of ${DECORATIONS.join(', ')}.` });
  if (bg.image !== undefined && bg.image !== null && bg.image !== '' && !(RESOURCE.test(bg.image) || HTTPS.test(bg.image) || DATA_IMAGE.test(bg.image))) out.push({ path: '/image', message: 'Choose the background picture from Project Resources.' });
  if (bg.imageMode !== undefined && !IMAGE_MODES.includes(bg.imageMode)) out.push({ path: '/imageMode', message: 'Image mode must be cover, contain or stretch.' });
  if (bg.imageOpacity !== undefined && !(Number(bg.imageOpacity) >= 0.1 && Number(bg.imageOpacity) <= 1)) out.push({ path: '/imageOpacity', message: 'Image opacity must be between 0.1 and 1.' });
  return out;
}

/** CSS background for the Studio designer canvas (the decoration is drawn as an SVG on top). assetUrl(key): the asset's URL. */
export function backgroundCss(bg, assetUrl) {
  const r = resolveBackground(bg);
  if (!r) return {};
  const layers = [];
  const uri = r.image && (r.image.resourceKey ? (assetUrl && assetUrl(r.image.resourceKey)) || '' : r.image.uri);
  if (uri) layers.push(`url("${uri.replace(/"/g, '%22')}") center / ${r.image.mode === 'stretch' ? '100% 100%' : r.image.mode} no-repeat`);
  if (r.gradient) {
    const angle = r.gradient.x2 === 1 && r.gradient.y2 === 1 ? '135deg' : r.gradient.x2 === 1 ? '90deg' : '180deg';
    layers.push(`linear-gradient(${angle}, ${r.gradient.from}, ${r.gradient.to})`);
  }
  return { background: [...layers, r.color || ''].filter(Boolean).join(', ') };
}
