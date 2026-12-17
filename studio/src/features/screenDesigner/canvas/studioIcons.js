/**
 * Studio replacement for the generated `services/icons.js` (vite.config.js routes the shared Icon
 * component here). Loads the Bootstrap Icons sprite once, lazily, and serves the same
 * [{ d, fillRule }] path data that the generator embeds in apps.
 */
import { useEffect, useState } from 'react';

let icons = null;
let loading = null;
const listeners = new Set();

const num = (el, key) => Number(el.getAttribute(key) || 0);

/** circle / rect as path data (same conversion as generator/src/generator/iconData.js). */
function toPath(el) {
  if (el.tagName === 'path') return el.getAttribute('d');
  if (el.tagName === 'circle') {
    const [cx, cy, r] = [num(el, 'cx'), num(el, 'cy'), num(el, 'r')];
    return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
  }
  const [x, y, w, h, rx] = [num(el, 'x'), num(el, 'y'), num(el, 'width'), num(el, 'height'), num(el, 'rx')];
  if (!rx) return `M${x} ${y}h${w}v${h}h${-w}z`;
  return `M${x + rx} ${y}h${w - 2 * rx}a${rx} ${rx} 0 0 1 ${rx} ${rx}v${h - 2 * rx}a${rx} ${rx} 0 0 1 ${-rx} ${rx}h${-(w - 2 * rx)}a${rx} ${rx} 0 0 1 ${-rx} ${-rx}v${-(h - 2 * rx)}a${rx} ${rx} 0 0 1 ${rx} ${-rx}z`;
}

function load() {
  if (!loading) {
    loading = import('bootstrap-icons/bootstrap-icons.svg?raw').then(({ default: sprite }) => {
      const doc = new DOMParser().parseFromString(sprite, 'image/svg+xml');
      const map = {};
      doc.querySelectorAll('symbol').forEach((symbol) => {
        map[symbol.id] = [...symbol.querySelectorAll('path, circle, rect')].map((el) => {
          const fillRule = el.getAttribute('fill-rule');
          return fillRule ? { d: toPath(el), fillRule } : { d: toPath(el) };
        });
      });
      icons = map;
      listeners.forEach((fn) => fn());
      listeners.clear();
    });
  }
  return loading;
}

/** Same contract as the generated useIcon(name): path data or null (null until the sprite has loaded). */
export function useIcon(name) {
  const [, setReady] = useState(Boolean(icons));
  useEffect(() => {
    if (icons) return undefined;
    const fn = () => setReady(true);
    listeners.add(fn);
    load();
    return () => listeners.delete(fn);
  }, []);
  return icons ? icons[String(name || '').replace(/^bi-/, '')] || null : null;
}
