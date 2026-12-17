'use strict';

/**
 * Bootstrap Icons as SVG path data (CR-002 Icon component; same icon set as the Studio).
 * Generated apps embed only the icons a project uses, so no icon font is shipped.
 */
const fs = require('fs');
const path = require('path');

const ICON_DIR = path.join(path.dirname(require.resolve('bootstrap-icons/package.json')), 'icons');
let names = null;

/** "bi-star-fill" and "star-fill" both mean the star-fill icon. */
const normalizeIconName = (name) => String(name || '').replace(/^bi-/, '');

function iconNames() {
  if (!names) {
    names = new Set(
      fs
        .readdirSync(ICON_DIR)
        .filter((f) => f.endsWith('.svg'))
        .map((f) => f.slice(0, -4)),
    );
  }
  return names;
}

const isIconName = (name) => iconNames().has(normalizeIconName(name));

const attr = (tag, key) => {
  const m = new RegExp(`\\s${key}="([^"]*)"`).exec(tag);
  return m ? m[1] : null;
};

/** circle / rect (only a handful of Bootstrap icons use them) as equivalent path data. */
function shapeToPath(tag) {
  if (tag.startsWith('<circle')) {
    const cx = Number(attr(tag, 'cx'));
    const cy = Number(attr(tag, 'cy'));
    const r = Number(attr(tag, 'r'));
    return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
  }
  const x = Number(attr(tag, 'x') || 0);
  const y = Number(attr(tag, 'y') || 0);
  const w = Number(attr(tag, 'width'));
  const h = Number(attr(tag, 'height'));
  const rx = Number(attr(tag, 'rx') || 0);
  if (!rx) return `M${x} ${y}h${w}v${h}h${-w}z`;
  return `M${x + rx} ${y}h${w - 2 * rx}a${rx} ${rx} 0 0 1 ${rx} ${rx}v${h - 2 * rx}a${rx} ${rx} 0 0 1 ${-rx} ${rx}h${-(w - 2 * rx)}a${rx} ${rx} 0 0 1 ${-rx} ${-rx}v${-(h - 2 * rx)}a${rx} ${rx} 0 0 1 ${rx} ${-rx}z`;
}

/** [{ d, fillRule? }] in a 16x16 viewBox, or null for an unknown icon. */
function iconPaths(name) {
  const n = normalizeIconName(name);
  if (!iconNames().has(n)) return null;
  const svg = fs.readFileSync(path.join(ICON_DIR, `${n}.svg`), 'utf8');
  return [...svg.matchAll(/<(path|circle|rect)\b[^>]*>/g)].map((m) => {
    const tag = m[0];
    const d = m[1] === 'path' ? attr(tag, 'd') : shapeToPath(tag);
    const fillRule = attr(tag, 'fill-rule');
    return fillRule ? { d, fillRule } : { d };
  });
}

module.exports = { iconPaths, isIconName, normalizeIconName, iconNames };
