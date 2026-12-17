/**
 * Container content alignment, expressed the way a designer thinks (left / middle / bottom ...) and mapped onto the
 * Container props `justifyContent` (main axis) and `alignItems` (cross axis). In a vertical stack the main axis is
 * vertical; in a row it is horizontal.
 */

const H_TO_FLEX = { left: 'start', center: 'center', right: 'end', stretch: 'stretch', between: 'space-between', around: 'space-around' };
const V_TO_FLEX = { top: 'start', middle: 'center', bottom: 'end', stretch: 'stretch', between: 'space-between' };
const invert = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [v, k]));
const FLEX_TO_H = invert(H_TO_FLEX);
const FLEX_TO_V = invert(V_TO_FLEX);

const isRow = (props) => (props || {}).direction === 'horizontal';
const real = (v) => (v && v !== 'auto' ? v : undefined);

// Which buttons make sense per axis: spacing only along the main axis, stretch only across it.
const MAIN_H = ['left', 'center', 'right', 'between', 'around'];
const CROSS_H = ['left', 'center', 'right', 'stretch'];
const MAIN_V = ['top', 'middle', 'bottom', 'between'];
const CROSS_V = ['top', 'middle', 'bottom', 'stretch'];

/** Buttons offered for the container's direction. */
export function contentChoices(props) {
  return isRow(props) ? { horizontal: MAIN_H, vertical: CROSS_V } : { horizontal: CROSS_H, vertical: MAIN_V };
}

/** Current alignment as { horizontal, vertical }; null where the default applies. */
export function contentAlignOf(props) {
  const p = props || {};
  const main = real(p.justifyContent);
  const cross = real(p.alignItems);
  return isRow(p)
    ? { horizontal: FLEX_TO_H[main] || null, vertical: FLEX_TO_V[cross] || null }
    : { horizontal: FLEX_TO_H[cross] || null, vertical: FLEX_TO_V[main] || null };
}

/** Props change for choosing `value` (or null = default) on one axis ('horizontal' | 'vertical'). */
export function contentAlignPatch(props, axis, value) {
  const row = isRow(props);
  const table = axis === 'horizontal' ? H_TO_FLEX : V_TO_FLEX;
  const flex = value ? table[value] : undefined;
  const isMain = (axis === 'horizontal') === row;
  return isMain ? { justifyContent: flex || 'auto' } : { alignItems: flex || 'auto' };
}

/** Props change for switching direction; keeps the visual alignment (left stays left) where it still makes sense. */
export function directionPatch(props, direction) {
  const next = { ...(props || {}), direction };
  const { horizontal, vertical } = contentAlignOf(props);
  const choices = contentChoices(next);
  const keep = (v, allowed) => (v && allowed.includes(v) ? v : null);
  const h = keep(horizontal, choices.horizontal);
  const v = keep(vertical, choices.vertical);
  const patch = { direction };
  Object.assign(patch, contentAlignPatch(next, 'horizontal', h), contentAlignPatch(next, 'vertical', v));
  return patch;
}

/** The element's own position in its parent (`alignSelf`), or null. */
export function selfAlignOf(style) {
  const v = (style || {}).alignSelf;
  return v && v !== 'auto' ? v : null;
}

/** Style value to store for a chosen position; null clears it. */
export function selfAlignValue(v) {
  return v || undefined;
}
