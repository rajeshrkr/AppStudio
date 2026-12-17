/**
 * Location & Tracking policy (Increment 76): a project-level setting stored with the device settings
 * (MobileCode_ProjectPermission.SettingsJson -> "locationPolicy"). One shared model for the backend, the Studio
 * and the generator.
 *
 *   requirement  'none'            location is not enforced
 *                'allScreens'      every screen needs location on                       (test case 1)
 *                'selectedScreens' only screens with screen.requiresLocation = true      (test case 2)
 *   geofence     sites from a stored procedure (SiteName, Latitude, Longitude, RadiusMeters); screens that need
 *                location also need the user inside a site                              (test case 3)
 *   tracking     'off' | 'always' (from sign-in to sign-out) | 'trip' (Start trip / Stop trip steps)
 *                | 'both' (always, with trip IDs while a trip runs); points are buffered on the phone and sent
 *                to a stored procedure in batches; background = also while the app is not visible (test case 4)
 *
 * Stored-procedure parameters are mapped to app values by name; the gateway rejects unknown parameters, so only
 * mapped parameters are sent.
 */
export const LOCATION_REQUIREMENTS = ['none', 'allScreens', 'selectedScreens'];
export const TRACKING_MODES = ['off', 'always', 'trip', 'both'];
export const GPS_INTERVALS = [10, 15, 30, 60, 120, 300];
/** App values a location procedure parameter can receive. */
export const GEOFENCE_SOURCES = ['userCode', 'sessionToken'];
export const TRACKING_SOURCES = ['userCode', 'sessionToken', 'tripId', 'pointsJson', 'pointCount'];
const OPERATION_ID = /^[A-Za-z0-9_.:-]{1,200}$/;
const PARAM_NAME = /^@?[A-Za-z_][A-Za-z0-9_]{0,127}$/;

export const DEFAULT_LOCATION_POLICY = Object.freeze({
  requirement: 'none',
  geofence: Object.freeze({ enabled: false, operationId: '', parameters: Object.freeze({}), refreshMinutes: 30, outsideMessage: 'You are outside the approved area.' }),
  tracking: Object.freeze({
    mode: 'off',
    background: false,
    intervalSeconds: 30,
    distanceMeters: 0,
    batchSize: 20,
    flushMinutes: 5,
    operationId: '',
    parameters: Object.freeze({}),
  }),
});

const clampInt = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};
const cleanParams = (map, sources) =>
  Object.fromEntries(
    Object.entries(map && typeof map === 'object' && !Array.isArray(map) ? map : {})
      .map(([k, v]) => [String(k).replace(/^@/, ''), v])
      .filter(([k, v]) => PARAM_NAME.test(k) && sources.includes(v)),
  );

/** A complete policy with defaults filled in and unknown values dropped. */
export function normalizeLocationPolicy(value) {
  const p = value && typeof value === 'object' ? value : {};
  const g = p.geofence && typeof p.geofence === 'object' ? p.geofence : {};
  const t = p.tracking && typeof p.tracking === 'object' ? p.tracking : {};
  return {
    requirement: LOCATION_REQUIREMENTS.includes(p.requirement) ? p.requirement : 'none',
    geofence: {
      enabled: g.enabled === true,
      operationId: typeof g.operationId === 'string' ? g.operationId.trim() : '',
      parameters: cleanParams(g.parameters, GEOFENCE_SOURCES),
      refreshMinutes: clampInt(g.refreshMinutes, 5, 1440, 30),
      outsideMessage: String(g.outsideMessage || DEFAULT_LOCATION_POLICY.geofence.outsideMessage).slice(0, 200),
    },
    tracking: {
      mode: TRACKING_MODES.includes(t.mode) ? t.mode : 'off',
      background: t.background === true,
      intervalSeconds: GPS_INTERVALS.includes(Number(t.intervalSeconds)) ? Number(t.intervalSeconds) : 30,
      distanceMeters: clampInt(t.distanceMeters, 0, 1000, 0),
      batchSize: clampInt(t.batchSize, 1, 200, 20),
      flushMinutes: clampInt(t.flushMinutes, 1, 60, 5),
      operationId: typeof t.operationId === 'string' ? t.operationId.trim() : '',
      parameters: cleanParams(t.parameters, TRACKING_SOURCES),
    },
  };
}

/** True when the app needs the location runtime at all. */
export const usesLocationRuntime = (policy) => {
  const p = normalizeLocationPolicy(policy);
  return p.requirement !== 'none' || p.geofence.enabled || p.tracking.mode !== 'off';
};

/**
 * Checks a policy against the device permissions. Returns [{ field, message }] (empty = valid).
 * permissions: { location, backgroundLocation } from the same device settings.
 * options.requireProcedures (default true): the geofence / tracking procedures must be chosen. Saving settings
 * passes false (a new project has no SQL connection yet); export always requires them.
 */
export function validateLocationPolicy(value, permissions = {}, { requireProcedures = true } = {}) {
  const errors = [];
  const err = (field, message) => errors.push({ field: `/locationPolicy${field}`, message });
  if (value === undefined || value === null) return errors;
  if (typeof value !== 'object' || Array.isArray(value)) return [{ field: '/locationPolicy', message: 'Location policy must be an object.' }];
  if (value.requirement !== undefined && !LOCATION_REQUIREMENTS.includes(value.requirement)) err('/requirement', `Location requirement must be one of ${LOCATION_REQUIREMENTS.join(', ')}.`);
  const t = value.tracking || {};
  if (t.mode !== undefined && !TRACKING_MODES.includes(t.mode)) err('/tracking/mode', `Tracking mode must be one of ${TRACKING_MODES.join(', ')}.`);
  if (t.intervalSeconds !== undefined && !GPS_INTERVALS.includes(Number(t.intervalSeconds))) err('/tracking/intervalSeconds', `GPS interval must be one of ${GPS_INTERVALS.join(', ')} seconds.`);
  const p = normalizeLocationPolicy(value);
  if (usesLocationRuntime(p) && !permissions.location) err('', 'Turn on the Location permission: the location policy needs it.');
  if (p.geofence.enabled) {
    if (requireProcedures && !OPERATION_ID.test(p.geofence.operationId)) err('/geofence/operationId', 'Choose the stored procedure that returns the approved sites.');
    if (p.requirement === 'none') err('/geofence/enabled', 'A geofence applies to screens that need location: choose All screens or Selected screens.');
  }
  if (p.tracking.mode !== 'off') {
    if (!OPERATION_ID.test(p.tracking.operationId)) {
      if (requireProcedures) err('/tracking/operationId', 'Choose the stored procedure that receives the GPS points.');
    } else if (!Object.values(p.tracking.parameters).includes('pointsJson')) err('/tracking/parameters', 'Map one procedure parameter to "GPS points (JSON)".');
    if (p.tracking.background && !permissions.backgroundLocation) err('/tracking/background', 'Turn on the Background Location permission (with its explanation) for background tracking.');
  }
  return errors;
}

/**
 * Device settings with the permissions a location policy needs switched on (Location; Background Location for
 * background tracking), with default explanations where none is written. settings: { permissions, reasons,
 * locationPolicy, ... }. Returns the settings unchanged when the policy does not use location.
 */
export function applyLocationPermissions(settings) {
  const policy = normalizeLocationPolicy(settings.locationPolicy);
  if (!usesLocationRuntime(policy)) return settings;
  const background = policy.tracking.mode !== 'off' && policy.tracking.background;
  const reasons = { ...(settings.reasons || {}) };
  if (!String(reasons.location || '').trim()) reasons.location = 'Your location is checked to use this app and its approved work areas.';
  if (background && !String(reasons.backgroundLocation || '').trim())
    reasons.backgroundLocation = 'Your location is recorded during duty, also when the app is closed, for trip and vehicle tracking.';
  return { ...settings, locationPolicy: policy, reasons, permissions: { ...(settings.permissions || {}), location: true, ...(background ? { backgroundLocation: true } : {}) } };
}

/** What is still missing before export (for a hint in the Studio): [message]. */
export function locationPolicyTodo(value) {
  const p = normalizeLocationPolicy(value);
  const todo = [];
  if (p.geofence.enabled && !p.geofence.operationId) todo.push('Choose the geofence stored procedure.');
  if (p.tracking.mode !== 'off' && !p.tracking.operationId) todo.push('Choose the tracking stored procedure.');
  return todo;
}

/** Suggested app value for a procedure parameter name ('' = not sent). */
export function suggestLocationSource(paramName, kind) {
  const n = String(paramName).replace(/^@/, '').toLowerCase();
  if (/token|session/.test(n)) return 'sessionToken';
  if (/^(user|emp|employee|staff|driver|login|approver)(code|id|no|name)?$|usercode|empcode|employeecode|drivercode/.test(n)) return 'userCode';
  if (kind === 'tracking') {
    if (/trip/.test(n)) return 'tripId';
    if (/json|points|locations|positions|batch/.test(n)) return 'pointsJson';
    if (/count/.test(n)) return 'pointCount';
  }
  return '';
}
