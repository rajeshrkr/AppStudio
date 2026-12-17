import { AppState } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { gatewayRequest } from './apiClient';
import { registerLocationService } from './locationBridge';
import { LOCATION_POLICY as P } from './locationConfig';
import { buildParameters, checkInside, parseSites, takeBatch, toPoint } from './locationLogic';

/**
 * Location & Tracking runtime (project setting, Increment 76). Generated only when the policy is on.
 * - Geofence: approved sites come from a stored procedure, refreshed every `refreshMinutes`.
 * - Tracking: GPS points are buffered on the phone (kept while offline) and sent to a stored procedure in
 *   batches as PointsJson. "always"/"both" track from sign-in to sign-out; "trip" between Start trip and Stop trip.
 *   With background tracking, points keep coming while the app is not visible (Android shows a notification).
 * Nothing here holds credentials: calls go through registered gateway operations like every data source.
 */
const TASK = 'rnlcs-location-tracking';
const KEYS = { points: 'rnlcs_location_points', trip: 'rnlcs_location_trip', lastFlush: 'rnlcs_location_last_flush', tracking: 'rnlcs_location_tracking' };
const MAX_BUFFER = 5000;
const tracking = P.tracking;
const geofence = P.geofence;

const state = { sites: null, sitesAt: 0, subscription: null, timer: null, flushing: false, startedBackground: false };

async function identity() {
  const [sessionToken, userCode, tripId] = await Promise.all([
    SecureStore.getItemAsync('rnlcs_session_token').catch(() => null),
    SecureStore.getItemAsync('rnlcs_user_code').catch(() => null),
    AsyncStorage.getItem(KEYS.trip).catch(() => null),
  ]);
  return { sessionToken, userCode, tripId: tripId || null };
}

// ---------- GPS point buffer ----------
async function readPoints() {
  try {
    const raw = await AsyncStorage.getItem(KEYS.points);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function addPoints(locations, background) {
  if (!locations || !locations.length) return;
  const { tripId } = await identity();
  const points = await readPoints();
  locations.forEach((l) => points.push(toPoint(l.coords, l.timestamp, { tripId, background })));
  // Oldest points go first when the phone has been offline for a very long time.
  await AsyncStorage.setItem(KEYS.points, JSON.stringify(points.slice(-MAX_BUFFER)));
}

/** Sends buffered points in batches. force = send everything now (sign-out, Stop trip). */
async function flush(force = false) {
  if (state.flushing || !tracking.operationId) return;
  state.flushing = true;
  try {
    for (let round = 0; round < 50; round += 1) {
      const points = await readPoints();
      const lastFlushAt = Number(await AsyncStorage.getItem(KEYS.lastFlush)) || 0;
      const batch = takeBatch(points, { batchSize: tracking.batchSize, flushMinutes: tracking.flushMinutes, lastFlushAt, force });
      if (!batch.length) return;
      const who = await identity();
      const parameters = buildParameters(tracking.parameters, {
        userCode: who.userCode,
        sessionToken: who.sessionToken,
        tripId: batch[batch.length - 1].tripId || who.tripId,
        pointsJson: JSON.stringify(batch),
        pointCount: batch.length,
      });
      await gatewayRequest(tracking.operationId, parameters, { timeoutMs: 30000 });
      // Remove exactly the points that were sent (new ones may have arrived meanwhile).
      const now = await readPoints();
      await AsyncStorage.setItem(KEYS.points, JSON.stringify(now.slice(batch.length)));
      await AsyncStorage.setItem(KEYS.lastFlush, String(Date.now()));
      if (!force && now.length - batch.length < tracking.batchSize) return;
    }
  } catch {
    // Offline or server error: the points stay in the buffer and go with the next batch.
  } finally {
    state.flushing = false;
  }
}

if (tracking.mode !== 'off' && tracking.background) {
  // Must be defined when the JavaScript bundle loads, also when Android wakes the app only for this task.
  TaskManager.defineTask(TASK, async ({ data, error }) => {
    if (error || !data) return;
    await addPoints(data.locations, AppState.currentState !== 'active');
    await flush();
  });
}

// ---------- Tracking ----------
async function startTracking() {
  if (tracking.mode === 'off' || state.subscription || state.startedBackground) return;
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return;
  const accuracy = tracking.intervalSeconds <= 15 ? Location.Accuracy.High : Location.Accuracy.Balanced;
  const options = { accuracy, timeInterval: tracking.intervalSeconds * 1000, distanceInterval: tracking.distanceMeters };
  if (tracking.background) {
    const bg = await Location.requestBackgroundPermissionsAsync().catch(() => ({ status: 'denied' }));
    if (bg.status === 'granted') {
      await Location.startLocationUpdatesAsync(TASK, {
        ...options,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: { notificationTitle: 'Location tracking is on', notificationBody: 'Your location is recorded while you are on duty.', killServiceOnDestroy: false },
      });
      state.startedBackground = true;
    }
  }
  // Foreground only (or background permission refused): track while the app is open.
  if (!state.startedBackground) state.subscription = await Location.watchPositionAsync(options, (l) => addPoints([l], false));
  await AsyncStorage.setItem(KEYS.tracking, '1');
  if (!state.timer) state.timer = setInterval(() => flush(), 60000);
}

async function stopTracking() {
  if (state.subscription) state.subscription.remove();
  state.subscription = null;
  if (state.startedBackground || (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false))) await Location.stopLocationUpdatesAsync(TASK).catch(() => {});
  state.startedBackground = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  await AsyncStorage.removeItem(KEYS.tracking);
  await flush(true);
}

// ---------- Geofence ----------
async function loadSites(force = false) {
  if (!geofence.enabled) return [];
  if (!force && state.sites && Date.now() - state.sitesAt < geofence.refreshMinutes * 60000) return state.sites;
  const who = await identity();
  // A procedure that needs the user code can run only after sign-in.
  if (Object.values(geofence.parameters).includes('userCode') && !who.userCode) return state.sites;
  try {
    const response = await gatewayRequest(geofence.operationId, buildParameters(geofence.parameters, who), { timeoutMs: 20000 });
    state.sites = parseSites(response);
    state.sitesAt = Date.now();
  } catch {
    // Keep the last sites when the server cannot be reached.
  }
  return state.sites;
}

async function currentPosition() {
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 15000));
  const fresh = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null);
  return (await Promise.race([fresh, timeout])) || (await Location.getLastKnownPositionAsync({ maxAge: 60000 }).catch(() => null));
}

/**
 * Current position, and (with a geofence and requireInside) whether it is inside an approved site.
 * Returns { ok, reason, canAskAgain, latitude, longitude, accuracy, siteName, distanceMeters }.
 */
async function checkLocation({ requireInside = true, ask = true } = {}) {
  let permission = await Location.getForegroundPermissionsAsync();
  if (permission.status !== 'granted' && ask && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted')
    return { ok: false, canAskAgain: permission.canAskAgain, reason: 'Location permission is off. Allow location for this app to continue.' };
  if (!(await Location.hasServicesEnabledAsync())) return { ok: false, canAskAgain: true, reason: 'Turn on location (GPS) on your phone to continue.' };
  const position = await currentPosition();
  if (!position) return { ok: false, canAskAgain: true, reason: 'Your location could not be read. Move to an open area and try again.' };
  const { latitude, longitude, accuracy } = position.coords;
  const base = { latitude, longitude, accuracy, siteName: null, distanceMeters: null };
  if (!geofence.enabled || !requireInside) return { ok: true, ...base };
  const sites = await loadSites();
  if (sites === null) return { ok: false, ...base, reason: 'The approved locations could not be loaded. Check your connection, or sign in again.' };
  if (!sites.length) return { ok: false, ...base, reason: 'No approved location is assigned to you.' };
  const r = checkInside(position.coords, sites);
  if (r.inside) return { ok: true, ...base, siteName: r.site.siteName, distanceMeters: r.distanceMeters };
  const nearest = r.site.siteName ? ` Nearest: ${r.site.siteName}, about ${r.distanceMeters} m away.` : '';
  return { ok: false, ...base, siteName: null, distanceMeters: r.distanceMeters, reason: `${geofence.outsideMessage}${nearest}` };
}

const tracksWhileSignedIn = tracking.mode === 'always' || tracking.mode === 'both';

registerLocationService({
  checkLocation,
  async signedIn() {
    if (geofence.enabled) await loadSites(true);
    if (tracksWhileSignedIn) await startTracking();
  },
  async signedOut() {
    await AsyncStorage.removeItem(KEYS.trip);
    if (tracking.mode !== 'off') await stopTracking();
    state.sites = null;
  },
  async startTrip(tripId) {
    if (tracking.mode !== 'trip' && tracking.mode !== 'both') throw new Error('Trip tracking is not enabled (Project > Location & Tracking > Tracking mode).');
    await flush(true); // points before the trip keep their own (empty) trip ID
    await AsyncStorage.setItem(KEYS.trip, tripId || `T${Date.now()}`);
    await startTracking();
  },
  async stopTrip() {
    if (tracking.mode !== 'trip' && tracking.mode !== 'both') throw new Error('Trip tracking is not enabled (Project > Location & Tracking > Tracking mode).');
    await flush(true);
    await AsyncStorage.removeItem(KEYS.trip);
    if (tracking.mode === 'trip') await stopTracking();
  },
});

/** App start: resume tracking for a signed-in user ("always"/"both") or a running trip ("trip"). */
(async () => {
  const who = await identity();
  if (geofence.enabled && who.sessionToken) loadSites(true);
  if ((tracksWhileSignedIn && who.sessionToken) || (tracking.mode === 'trip' && who.tripId)) await startTracking();
  await flush();
})().catch(() => {});

AppState.addEventListener('change', (s) => {
  if (s === 'active') flush();
});
