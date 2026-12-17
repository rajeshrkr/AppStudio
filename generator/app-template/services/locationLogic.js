/**
 * Location & Tracking: pure helpers (no native imports), shared by the generated app, the Studio Preview and tests.
 */

/** Distance in metres between two points (haversine). */
export function distanceMeters(a, b) {
  const R = 6371000;
  const rad = (d) => (Number(d) * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const pick = (row, names) => {
  const keys = Object.keys(row || {});
  for (const n of names) {
    const k = keys.find((x) => x.toLowerCase() === n);
    if (k !== undefined && row[k] !== null && row[k] !== '') return row[k];
  }
  return undefined;
};

/**
 * Sites from the geofence procedure's first result set. Columns (any case): SiteName / Name, Latitude / Lat,
 * Longitude / Lng / Long, RadiusMeters / Radius (default 100 m). Rows without valid coordinates are skipped.
 */
export function parseSites(response) {
  const rows = (response && response.resultSets && response.resultSets[0] && response.resultSets[0].rows) || (Array.isArray(response) ? response : []);
  return rows
    .map((row) => ({
      siteName: String(pick(row, ['sitename', 'name', 'site', 'locationname']) ?? ''),
      latitude: Number(pick(row, ['latitude', 'lat'])),
      longitude: Number(pick(row, ['longitude', 'lng', 'long', 'lon'])),
      radiusMeters: Number(pick(row, ['radiusmeters', 'radius', 'radiusm'])) || 100,
    }))
    .filter((s) => Number.isFinite(s.latitude) && Number.isFinite(s.longitude) && Math.abs(s.latitude) <= 90 && Math.abs(s.longitude) <= 180 && s.radiusMeters > 0);
}

/**
 * Is the position inside one of the sites? The GPS accuracy (up to 100 m) is allowed as tolerance, so a reading
 * near the edge of a site is not refused. Returns { inside, site, distanceMeters } (nearest site).
 */
export function checkInside(position, sites) {
  if (!position || !Array.isArray(sites) || !sites.length) return { inside: false, site: null, distanceMeters: null };
  const tolerance = Math.min(100, Math.max(0, Number(position.accuracy) || 0));
  let best = null;
  sites.forEach((site) => {
    const d = distanceMeters(position, site);
    if (!best || d - site.radiusMeters < best.d - best.site.radiusMeters) best = { site, d };
  });
  return { inside: best.d <= best.site.radiusMeters + tolerance, site: best.site, distanceMeters: Math.round(best.d) };
}

/** Does the policy require location on this route? */
export function routeNeedsLocation(policy, routeName, selectedRoutes = []) {
  if (!policy || !routeName || routeName === 'index') return false;
  if (policy.requirement === 'allScreens') return true;
  if (policy.requirement === 'selectedScreens') return selectedRoutes.includes(routeName);
  return false;
}

/** A GPS point as stored in the buffer and sent in PointsJson. */
export function toPoint(coords, timestamp, extra = {}) {
  const round = (v, d) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(Number(v).toFixed(d)));
  return {
    latitude: round(coords.latitude, 6),
    longitude: round(coords.longitude, 6),
    accuracy: round(coords.accuracy, 1),
    speed: round(coords.speed, 2),
    heading: round(coords.heading, 1),
    altitude: round(coords.altitude, 1),
    capturedAt: new Date(timestamp || Date.now()).toISOString(),
    tripId: extra.tripId || null,
    background: Boolean(extra.background),
  };
}

/**
 * Procedure parameters for a location call: { param: source } -> { param: value }. Only mapped parameters
 * are sent (the gateway refuses unknown ones). values: { userCode, sessionToken, tripId, pointsJson, pointCount }.
 */
export function buildParameters(mapping, values) {
  return Object.fromEntries(Object.entries(mapping || {}).map(([param, source]) => [param, values[source] === undefined ? null : values[source]]));
}

/** Points to send now: a batch when the buffer is full, or everything when it is time to flush. */
export function takeBatch(points, { batchSize, flushMinutes, lastFlushAt, now = Date.now(), force = false }) {
  if (!points.length) return [];
  const due = force || points.length >= batchSize || now - (lastFlushAt || 0) >= flushMinutes * 60000;
  return due ? points.slice(0, Math.max(1, batchSize)) : [];
}
