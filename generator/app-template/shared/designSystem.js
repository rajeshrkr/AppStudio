/**
 * Design system for generated app screens: the spacing, corner radius, border and font size scales the Style tab
 * offers, and the design check (UX warnings, a score and one-click fixes) shown in the Screen Designer.
 * Pure, without imports: shared by the Studio and the generator tests.
 */

/** Spacing steps (dp) for margin and padding: a 4-point grid. */
export const SPACING = [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64];
/** Corner radius steps (dp); 999 is a pill / circle. */
export const RADIUS = [0, 4, 8, 12, 16, 24, 999];
/** Border width steps (dp). */
export const BORDER = [0, 1, 2, 4];
/** Named font sizes (sp). */
export const FONT_SIZES = [
  { size: 12, label: 'Caption' },
  { size: 13, label: 'Small' },
  { size: 15, label: 'Body' },
  { size: 17, label: 'Large' },
  { size: 20, label: 'Title' },
  { size: 24, label: 'Heading 2' },
  { size: 30, label: 'Heading 1' },
  { size: 36, label: 'Display' },
];

const SPACING_KEYS = ['marginTop', 'marginBottom', 'marginHorizontal', 'paddingVertical', 'paddingHorizontal'];
/** Style key -> scale. Keys not listed here are free values. */
export const STYLE_SCALES = {
  ...Object.fromEntries(SPACING_KEYS.map((k) => [k, SPACING])),
  borderRadius: RADIUS,
  borderWidth: BORDER,
  fontSize: FONT_SIZES.map((f) => f.size),
};

export const scaleFor = (key) => STYLE_SCALES[key] || null;

/** Nearest step of a scale (ties go to the smaller step). */
export function snapTo(scale, value) {
  const n = Number(value);
  if (!Number.isFinite(n) || !scale || !scale.length) return value;
  return scale.reduce((best, s) => (Math.abs(s - n) < Math.abs(best - n) ? s : best), scale[0]);
}

export function isOnScale(key, value) {
  const scale = scaleFor(key);
  return !scale || typeof value !== 'number' || scale.includes(value);
}

/** Label for a step in the Style tab, e.g. "15 Body" or "16". */
export function stepLabel(key, value) {
  if (key === 'fontSize') {
    const f = FONT_SIZES.find((x) => x.size === value);
    if (f) return `${f.label} (${value})`;
  }
  if (key === 'borderRadius' && value === 999) return 'Pill (999)';
  return String(value);
}

/** The minimum touch target (dp) recommended by Android and iOS. */
export const MIN_TOUCH = 44;

// ---------------------------------------------------------------- colour helpers
const HEX = /^#([0-9a-fA-F]{6})$/;
function luminance(hex) {
  const m = HEX.exec(hex || '');
  if (!m) return null;
  const v = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
/** WCAG contrast ratio of two #RRGGBB colours (null if either is not a colour). */
export function contrastRatio(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  if (x === null || y === null) return null;
  const [hi, lo] = x > y ? [x, y] : [y, x];
  return (hi + 0.05) / (lo + 0.05);
}

// ---------------------------------------------------------------- tree helpers
function walk(list, visit, parent = null, path = '/components') {
  (list || []).forEach((node, i) => {
    if (!node || typeof node !== 'object') return;
    const ptr = `${path}/${i}`;
    visit(node, parent, ptr);
    if (Array.isArray(node.children)) walk(node.children, visit, node, `${ptr}/children`);
    if (node.slots && typeof node.slots === 'object') Object.entries(node.slots).forEach(([s, l]) => walk(l, visit, node, `${ptr}/slots/${s}`));
  });
}
const clone = (v) => JSON.parse(JSON.stringify(v));
function findById(design, id) {
  let hit = null;
  walk(design.components, (n) => {
    if (n.id === id) hit = n;
  });
  return hit;
}
const humanize = (s) =>
  String(s || '')
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
const label = (n) => n.name || n.id;
const isPlainText = (v) => typeof v === 'string';
const hasEvents = (n) => n.events && Object.values(n.events).some(Boolean);

const TOUCH_TYPES = ['Button', 'Accept', 'Reject', 'ApprovalAction'];
const LIST_TYPES = ['CardList', 'DataGrid'];
const PENALTY = { error: 12, warning: 6, info: 2 };

/**
 * Checks a screen design against UX rules. theme: the built App Theme ({ colors }) - optional.
 * Returns { score 0-100, grade, issues: [{ code, severity, nodeId, field, message, fix? }] }.
 * An issue with fix: true can be corrected by applyDesignFix(design, issue).
 */
export function designCheck(design, theme) {
  const issues = [];
  const colors = (theme && theme.colors) || {};
  const add = (code, severity, node, ptr, message, fix = false) => issues.push({ code, severity, nodeId: node ? node.id : null, field: ptr || '', message, fix });
  if (!design || typeof design !== 'object') return { score: 0, grade: 'Needs work', issues: [{ code: 'empty', severity: 'error', nodeId: null, field: '', message: 'No design.', fix: false }] };

  const screen = design.screen || {};
  if (!String(screen.title || '').trim()) add('screen-title', 'warning', null, '/screen/title', 'The screen has no title: users see a blank title bar.', true);
  const roots = design.components || [];
  if (!roots.length) add('empty-screen', 'info', null, '/components', 'The screen is empty. Start from a template or drag components from the palette.');

  const accents = new Set();
  const themeHex = new Set(Object.values(colors).filter((c) => typeof c === 'string').map((c) => c.toLowerCase()));
  let primaryButtons = [];
  const offScale = [];

  walk(roots, (n, parent, ptr) => {
    const style = n.style || {};
    const props = n.props || {};

    // Scales
    Object.entries(style).forEach(([k, v]) => {
      if (!isOnScale(k, v)) offScale.push({ n, ptr, k, v });
    });

    // Colour contrast of text on its own background (or the screen background)
    if (style.color) {
      const bg = style.backgroundColor || (parent && parent.style && parent.style.backgroundColor) || colors.surface || colors.background;
      const r = contrastRatio(style.color, bg);
      const big = (style.fontSize || 15) >= 20;
      if (r !== null && r < (big ? 3 : 4.5)) add('contrast', 'error', n, `${ptr}/style/color`, `${label(n)}: text colour is hard to read on its background (contrast ${r.toFixed(1)}:1, needs ${big ? 3 : 4.5}:1).`, true);
    }
    ['color', 'backgroundColor', 'borderColor'].forEach((k) => {
      const c = typeof style[k] === 'string' ? style[k].toLowerCase() : null;
      if (c && !themeHex.has(c) && c !== '#ffffff' && c !== '#000000') accents.add(c);
    });

    // Small text
    if (typeof style.fontSize === 'number' && style.fontSize < 12) add('tiny-text', 'warning', n, `${ptr}/style/fontSize`, `${label(n)}: text smaller than 12 is hard to read on a phone.`, true);

    // Touch targets
    if ((TOUCH_TYPES.includes(n.type) || (n.type === 'Icon' && hasEvents(n))) && typeof style.height === 'number' && style.height < MIN_TOUCH)
      add('touch-target', 'warning', n, `${ptr}/style/height`, `${label(n)}: ${style.height} dp is too small to tap reliably (at least ${MIN_TOUCH}).`, true);

    // Buttons
    if (n.type === 'Button') {
      if ((props.variant || 'primary') === 'primary') primaryButtons.push({ n, ptr });
      if (isPlainText(props.text) && props.text.length > 24) add('long-button', 'info', n, `${ptr}/props/text`, `${label(n)}: button text over 24 characters wraps on small phones; keep it to a short verb.`);
      if (!props.text && !props.icon) add('blank-button', 'error', n, `${ptr}/props/text`, `${label(n)}: the button has neither text nor an icon.`);
    }

    // Lists
    if (LIST_TYPES.includes(n.type) && !String(props.emptyText || '').trim()) add('list-empty', 'warning', n, `${ptr}/props/emptyText`, `${label(n)}: no message for an empty list; users see a blank area.`, true);

    // Images
    if (n.type === 'Image' && !String(props.alt || '').trim()) add('image-alt', 'info', n, `${ptr}/props/alt`, `${label(n)}: no description for screen readers (Alt text).`, true);

    // Containers nested too deep make the layout hard to maintain
    if (n.type === 'Container' && ptr.split('/children/').length > 5) add('deep-nesting', 'info', n, ptr, `${label(n)}: containers nested more than 4 levels deep; consider a simpler layout.`);
  });

  if (offScale.length) {
    offScale.forEach(({ n, ptr, k, v }) => add('off-scale', 'warning', n, `${ptr}/style/${k}`, `${label(n)}: ${k} ${v} is not on the design scale (nearest ${snapTo(scaleFor(k), v)}).`, true));
  }
  if (primaryButtons.length >= 3)
    add('many-primary', 'warning', primaryButtons[1].n, primaryButtons[1].ptr, `${primaryButtons.length} primary buttons on one screen: keep one main action and make the others Secondary.`, true);
  if (accents.size > 3) add('accent-colors', 'warning', null, '/components', `${accents.size} custom colours besides the App Theme (${[...accents].slice(0, 5).join(', ')}): use theme colours for a consistent look.`);

  const penalty = issues.reduce((s, i) => s + PENALTY[i.severity], 0);
  const score = Math.max(0, 100 - penalty);
  const grade = score >= 90 ? 'Excellent' : score >= 75 ? 'Good' : score >= 50 ? 'Fair' : 'Needs work';
  return { score, grade, issues };
}

/** Applies the fix for one design-check issue. Returns a new design (unchanged copy if there is no fix). */
export function applyDesignFix(design, issue, theme) {
  const next = clone(design);
  const colors = (theme && theme.colors) || {};
  const n = issue.nodeId ? findById(next, issue.nodeId) : null;
  const keyOf = () => issue.field.split('/').pop();
  switch (issue.code) {
    case 'screen-title':
      next.screen = next.screen || {};
      next.screen.title = humanize(next.screen.routeName || 'Screen');
      break;
    case 'contrast': {
      if (!n) break;
      const bg = n.style.backgroundColor || colors.surface || '#ffffff';
      const dark = colors.text || '#1b2a41';
      n.style.color = (contrastRatio('#ffffff', bg) || 0) >= (contrastRatio(dark, bg) || 0) ? '#ffffff' : dark;
      break;
    }
    case 'tiny-text':
      if (n) n.style.fontSize = 12;
      break;
    case 'touch-target':
      if (n) n.style.height = MIN_TOUCH;
      break;
    case 'off-scale': {
      const k = keyOf();
      if (n && n.style && typeof n.style[k] === 'number') n.style[k] = snapTo(scaleFor(k), n.style[k]);
      break;
    }
    case 'many-primary': {
      let first = true;
      walk(next.components, (b) => {
        if (b.type !== 'Button' || ((b.props || {}).variant || 'primary') !== 'primary') return;
        if (first) first = false;
        else b.props = { ...(b.props || {}), variant: 'secondary' };
      });
      break;
    }
    case 'list-empty':
      if (n) n.props = { ...(n.props || {}), emptyText: 'Nothing to show yet.' };
      break;
    case 'image-alt':
      if (n) n.props = { ...(n.props || {}), alt: humanize(n.name || 'Image') };
      break;
    default:
      break;
  }
  return next;
}

/** Applies every fixable issue (one undo step in the designer). */
export function applyAllDesignFixes(design, theme) {
  let d = design;
  const tried = new Set();
  // Re-check after each fix: one fix (e.g. many-primary) can resolve several issues. A fix that changes nothing
  // (e.g. no readable colour on a mid-grey background) is skipped, not retried.
  for (let guard = 0; guard < 500; guard += 1) {
    const next = designCheck(d, theme).issues.find((i) => i.fix && !tried.has(`${i.code}|${i.field}`));
    if (!next) break;
    const fixed = applyDesignFix(d, next, theme);
    if (JSON.stringify(fixed) === JSON.stringify(d)) tried.add(`${next.code}|${next.field}`);
    else d = fixed;
  }
  return d;
}
