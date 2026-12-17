/**
 * Tracking Map geometry (Increment 80): the street grid, the route shapes and the point at a fraction of the
 * way. Import-free so the generator and its tests can load it too.
 */
export const W = 360;
export const H = 240;

/** Route shapes on the street grid (start first, destination last). */
export const ROUTES = {
  1: [[60, 40], [150, 40], [150, 110], [250, 110], [250, 190], [320, 190]],
  2: [[60, 190], [60, 110], [150, 110], [150, 40], [320, 40]],
  3: [[320, 40], [250, 40], [250, 110], [150, 110], [150, 190], [60, 190]],
  4: [[60, 40], [60, 110], [250, 110], [250, 190], [320, 190]],
};
export const ROADS = [
  [[0, 40], [W, 40]],
  [[0, 110], [W, 110]],
  [[0, 190], [W, 190]],
  [[60, 0], [60, H]],
  [[150, 0], [150, H]],
  [[250, 0], [250, H]],
  [[320, 0], [320, H]],
];
export const LANES = [
  [[0, 75], [150, 75]],
  [[250, 150], [W, 150]],
  [[105, 110], [105, H]],
  [[200, 0], [200, 110]],
  [[285, 40], [285, 110]],
];

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const pts = (list) => list.map((p) => p.join(',')).join(' ');

/** The point at `fraction` (0..1) of the way along a polyline, and the travelled part of the line. */
export function pointAlong(route, fraction) {
  const seg = route.slice(1).map((p, i) => Math.hypot(p[0] - route[i][0], p[1] - route[i][1]));
  const total = seg.reduce((a, b) => a + b, 0);
  let left = clamp(fraction, 0, 1) * total;
  const done = [route[0]];
  for (let i = 0; i < seg.length; i += 1) {
    const [a, b] = [route[i], route[i + 1]];
    if (left <= seg[i] || i === seg.length - 1) {
      const t = seg[i] ? clamp(left / seg[i], 0, 1) : 0;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      done.push(p);
      return { point: p, done };
    }
    left -= seg[i];
    done.push(b);
  }
  return { point: route[route.length - 1], done };
}

