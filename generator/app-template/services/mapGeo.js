/**
 * Map helpers (no imports): reading marker rows, the region that shows every marker, and the Web Mercator maths the
 * Studio's map draws its tiles with. Used by components/MapView.jsx (app) and MapView.web.jsx (Studio canvas / Preview).
 */

const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));
const okLat = (v) => Number.isFinite(v) && v >= -90 && v <= 90;
const okLng = (v) => Number.isFinite(v) && v >= -180 && v <= 180;

/** Marker colours by name (a row may also give #RRGGBB). */
const COLOURS = { red: '#d93025', green: '#188038', blue: '#1a73e8', orange: '#f29900', purple: '#8e24aa', grey: '#5f6368', gray: '#5f6368' };
export function markerColour(value, fallback = '#d93025') {
  const v = String(value || '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  return COLOURS[v] || fallback;
}

/**
 * Rows (from a stored procedure, or the design-time sample) -> markers. Rows without a valid position are skipped.
 * fields: { lat, lng, title, subtitle, colour }. Each marker keeps its row (onMarkerPress gives it to the action).
 */
export function readMarkers(rows, fields = {}) {
  const list = Array.isArray(rows) ? rows : rows && Array.isArray(rows.items) ? rows.items : [];
  const f = { lat: 'Latitude', lng: 'Longitude', title: 'Title', subtitle: 'Subtitle', colour: 'Color', ...fields };
  const pick = (row, key) => {
    if (!row || !key) return undefined;
    if (key in row) return row[key];
    const k = Object.keys(row).find((x) => x.toLowerCase() === String(key).toLowerCase());
    return k === undefined ? undefined : row[k];
  };
  return list
    .map((row, index) => ({
      index,
      latitude: num(pick(row, f.lat)),
      longitude: num(pick(row, f.lng)),
      title: pick(row, f.title) == null ? '' : String(pick(row, f.title)),
      subtitle: pick(row, f.subtitle) == null ? '' : String(pick(row, f.subtitle)),
      colour: markerColour(pick(row, f.colour)),
      row,
    }))
    .filter((m) => okLat(m.latitude) && okLng(m.longitude));
}

/** Zoom level (1 world .. 20 street) -> latitude / longitude span shown on a phone-sized map. */
export const spanOfZoom = (zoom) => 360 / Math.pow(2, Math.min(20, Math.max(1, Number(zoom) || 12)));

/**
 * The region the map opens at: around every marker when `fit` is on and there are markers, else the set centre.
 * Returns { latitude, longitude, latitudeDelta, longitudeDelta } (react-native-maps' region).
 */
export function initialRegion({ markers = [], fit = true, latitude, longitude, zoom = 12 }) {
  if (fit && markers.length) {
    const lats = markers.map((m) => m.latitude);
    const lngs = markers.map((m) => m.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    // A little margin around the markers; one marker alone gets a street-level view.
    const latSpan = Math.max((maxLat - minLat) * 1.4, 0.01);
    const lngSpan = Math.max((maxLng - minLng) * 1.4, 0.01);
    return { latitude: (minLat + maxLat) / 2, longitude: (minLng + maxLng) / 2, latitudeDelta: latSpan, longitudeDelta: lngSpan };
  }
  const lat = okLat(num(latitude)) ? num(latitude) : 13.0827;
  const lng = okLng(num(longitude)) ? num(longitude) : 80.2707;
  const span = spanOfZoom(zoom);
  return { latitude: lat, longitude: lng, latitudeDelta: span, longitudeDelta: span };
}

// ---- Web Mercator (Studio map tiles, 256 px) -----------------------------------------------------------------------
const TILE = 256;
const clampLat = (lat) => Math.max(-85.0511, Math.min(85.0511, lat));

/** World pixel position of a point at a zoom level. */
export function project(latitude, longitude, zoom) {
  const scale = TILE * Math.pow(2, zoom);
  const s = Math.sin((clampLat(latitude) * Math.PI) / 180);
  return { x: ((longitude + 180) / 360) * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale };
}

/** Point of a world pixel position (inverse of project). */
export function unproject(x, y, zoom) {
  const scale = TILE * Math.pow(2, zoom);
  const longitude = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const latitude = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { latitude, longitude };
}

/** Whole zoom level whose view of `width` x `height` pixels contains the region. */
export function zoomForRegion(region, width, height) {
  for (let z = 18; z >= 1; z -= 1) {
    const a = project(region.latitude + region.latitudeDelta / 2, region.longitude - region.longitudeDelta / 2, z);
    const b = project(region.latitude - region.latitudeDelta / 2, region.longitude + region.longitudeDelta / 2, z);
    if (Math.abs(b.x - a.x) <= width && Math.abs(b.y - a.y) <= height) return z;
  }
  return 1;
}

/**
 * Tiles covering a view of `width` x `height` centred on (latitude, longitude) at `zoom`:
 * [{ key, x, y, z, left, top }] with left / top in view pixels.
 */
export function tilesFor({ latitude, longitude, zoom, width, height }) {
  const c = project(latitude, longitude, zoom);
  const originX = c.x - width / 2;
  const originY = c.y - height / 2;
  const max = Math.pow(2, zoom);
  const tiles = [];
  for (let tx = Math.floor(originX / TILE); tx <= Math.floor((originX + width) / TILE); tx += 1) {
    for (let ty = Math.floor(originY / TILE); ty <= Math.floor((originY + height) / TILE); ty += 1) {
      if (ty < 0 || ty >= max) continue;
      const wrapped = ((tx % max) + max) % max;
      tiles.push({ key: `${zoom}/${tx}/${ty}`, x: wrapped, y: ty, z: zoom, left: tx * TILE - originX, top: ty * TILE - originY });
    }
  }
  return tiles;
}

/** View pixel position of a point (for markers on the Studio map). */
export function toView(point, view) {
  const c = project(view.latitude, view.longitude, view.zoom);
  const p = project(point.latitude, point.longitude, view.zoom);
  return { left: p.x - c.x + view.width / 2, top: p.y - c.y + view.height / 2 };
}

/** Point under a view pixel (a tap on the Studio map). */
export function fromView(left, top, view) {
  const c = project(view.latitude, view.longitude, view.zoom);
  return unproject(c.x - view.width / 2 + left, c.y - view.height / 2 + top, view.zoom);
}
