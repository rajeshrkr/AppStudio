/**
 * Indoor Navigation Map helpers: route points and markers in 0-100 percentages of the map.
 * Accepts what a stored procedure or a designer gives:
 *   [{ x, y }]  or  [[x, y]]  or the same as JSON text (e.g. RoutePoints "[[10,85],[20,85]]" from SQL).
 * Dependency-free (used by the app component, the Studio canvas and tests).
 */
const MAX_POINTS = 200;

const clampPct = (n) => Math.min(100, Math.max(0, n));

function fromJson(value) {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  if (!t) return [];
  try {
    return JSON.parse(t);
  } catch {
    return [];
  }
}

function toPoint(p) {
  const x = Array.isArray(p) ? p[0] : p && typeof p === 'object' ? p.x : undefined;
  const y = Array.isArray(p) ? p[1] : p && typeof p === 'object' ? p.y : undefined;
  if (x === null || x === undefined || x === '' || y === null || y === undefined || y === '') return null;
  const nx = Number(x);
  const ny = Number(y);
  return Number.isFinite(nx) && Number.isFinite(ny) ? { x: clampPct(nx), y: clampPct(ny) } : null;
}

/** Route points as [{ x, y }] (invalid points are left out). */
export function parseRoutePoints(value) {
  const list = fromJson(value);
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_POINTS).map(toPoint).filter(Boolean);
}

/** Markers as [{ x, y, label, type }] (type 'origin', 'destination' or other). */
export function parseMarkers(value) {
  const list = fromJson(value);
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 50)
    .map((m) => {
      const at = toPoint(m);
      if (!at) return null;
      const label = m && !Array.isArray(m) && m.label != null ? String(m.label).slice(0, 60) : '';
      const type = m && !Array.isArray(m) && typeof m.type === 'string' ? m.type : '';
      return { ...at, label, type };
    })
    .filter(Boolean);
}

/**
 * Pins to draw: the given markers, or, when there are none, the first and last route points labelled
 * with the entry gate and the destination.
 */
export function mapPins(markers, points, originLabel, destinationLabel) {
  const given = parseMarkers(markers);
  if (given.length) return given;
  if (!points.length) return [];
  const first = points[0];
  const last = points[points.length - 1];
  const pins = [{ ...first, label: originLabel || '', type: 'origin' }];
  if (points.length > 1) pins.push({ ...last, label: destinationLabel || '', type: 'destination' });
  return pins;
}

/** Length of the route in map percent (for "about N m" texts and tests). */
export function routeLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return total;
}
