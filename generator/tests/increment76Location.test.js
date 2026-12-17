'use strict';

/**
 * Increment 76: Location & Tracking policy. Test cases from the requirement:
 *  1. location on - all screens            2. location on - selected screens only
 *  3. location on - inside approved geofence (attendance)   4. background tracking (vehicle tracking)
 */
const { validateDesign, validateLocationPolicy, normalizeLocationPolicy, suggestLocationSource } = require('../src');
const { generateProject } = require('../src/generator/projectGenerator');
const catalog = require('../src/catalog/componentCatalog.json');
const { detailsDesign } = require('../../test-projects/approval-demo/approvalDemoDesigns');

const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));

const GEO_OP = '2:dbo.Attendance_Sites_sp';
const TRACK_OP = '2:dbo.Vehicle_Track_Save_sp';
const register = (operationKey, params) =>
  ['Development', 'Testing'].map((environment) => ({
    operationKey,
    environment,
    accessType: 'Write',
    riskLevel: 'Low',
    allowedRoles: ['Anonymous'],
    parameters: params.map((name) => ({ name, direction: 'in' })),
    resultSets: null,
  }));

/** Two screens: approval details (initial) and a copy on route "duty". */
function screens({ dutyRequiresLocation = false } = {}) {
  const a = detailsDesign({ connectionId: 2, masters });
  const b = detailsDesign({ connectionId: 2, masters });
  return [
    { screenId: 1, screenName: 'Details', status: 'Active', designVersionNo: 1, design: { ...a, screen: { ...a.screen, isInitial: true } } },
    {
      screenId: 2,
      screenName: 'Duty',
      status: 'Active',
      designVersionNo: 1,
      design: { ...b, screen: { ...b.screen, routeName: 'duty', title: 'Duty', ...(dutyRequiresLocation ? { requiresLocation: true } : {}) } },
    },
  ];
}

function generate(deviceSettings, opts = {}) {
  const list = screens(opts);
  const ops = [
    ...list[0].design.dataSources.flatMap((x) => register(x.operationId, x.inputs.map((i) => i.param))),
    ...(opts.unregistered ? [] : [...register(GEO_OP, ['EmpCode']), ...register(TRACK_OP, ['EmpCode', 'TripID', 'PointsJson'])]),
  ];
  try {
    return generateProject({
      project: {
        projectId: 9,
        projectName: 'Field',
        currentVersion: '1.0.0',
        expoSlug: 'field',
        androidPackage: 'com.mobilecode.field',
        apiBaseUrlDev: 'https://api.example.com',
        deviceSettings,
      },
      screens: list,
      gateway: { operations: ops, projectProcedures: ops.map((o) => o.operationKey), baseUrls: { development: 'https://gateway.example.com', testing: 'https://gateway-test.example.com' } },
      approvedComponents: approved,
    });
  } catch (e) {
    return { error: e };
  }
}
const file = (r, path) => (r.files || []).find((f) => f.path === path)?.content;
const device = (locationPolicy, permissions = {}) => ({
  permissions: { location: true, ...permissions },
  orientation: 'portrait',
  reasons: { location: 'Location for work', backgroundLocation: 'Vehicle tracking' },
  locationPolicy,
});

describe('Policy rules', () => {
  test('normalized with defaults; unknown values dropped', () => {
    const p = normalizeLocationPolicy({ requirement: 'x', tracking: { mode: 'both', intervalSeconds: 7, parameters: { '@TripID': 'tripId', Bad: 'nope' } } });
    expect(p.requirement).toBe('none');
    expect(p.tracking).toMatchObject({ mode: 'both', intervalSeconds: 30, batchSize: 20, parameters: { TripID: 'tripId' } });
  });

  test('needs the Location permission; background tracking needs Background Location; procedures needed only for export', () => {
    const policy = { requirement: 'allScreens', geofence: { enabled: true }, tracking: { mode: 'always', background: true } };
    const all = validateLocationPolicy(policy, {}).map((e) => e.field);
    expect(all).toEqual(
      expect.arrayContaining(['/locationPolicy', '/locationPolicy/geofence/operationId', '/locationPolicy/tracking/operationId', '/locationPolicy/tracking/background']),
    );
    const onSave = validateLocationPolicy(policy, { location: true, backgroundLocation: true }, { requireProcedures: false });
    expect(onSave).toEqual([]);
    expect(validateLocationPolicy({ requirement: 'none', geofence: { enabled: true, operationId: GEO_OP } }, { location: true })[0].field).toBe('/locationPolicy/geofence/enabled');
  });

  test('parameter names suggest app values', () => {
    expect(['EmpCode', 'UserID', '@SessionToken', 'TripID', 'PointsJson', 'PointCount', 'Remarks'].map((p) => suggestLocationSource(p, 'tracking'))).toEqual([
      'userCode',
      'userCode',
      'sessionToken',
      'tripId',
      'pointsJson',
      'pointCount',
      '',
    ]);
  });
});

describe('Steps in the design', () => {
  const base = () => {
    const d = detailsDesign({ connectionId: 2, masters });
    d.variables = [{ id: 'var_lat', type: 'number' }];
    d.workflows.push({
      id: 'wf_punch001',
      name: 'Punch in',
      start: 'act_punch001',
      nodes: [
        { id: 'act_punch001', action: 'CheckLocation', args: { requireInside: true, latitudeVariable: 'var_lat' }, next: 'act_punch002' },
        { id: 'act_punch002', action: 'StartTrip', args: { tripId: { type: 'formula', expr: '"T1"' } }, next: 'act_punch003' },
        { id: 'act_punch003', action: 'StopTrip', args: {} },
      ],
    });
    return d;
  };
  test('Check location, Start trip and Stop trip validate; screen.requiresLocation is a boolean', () => {
    expect(validateDesign(base()).errors).toEqual([]);
    const d = base();
    d.workflows.at(-1).nodes[0].args.siteVariable = 'var_none';
    d.screen.requiresLocation = 'yes';
    expect(validateDesign(d).errors.map((e) => e.message)).toEqual(
      expect.arrayContaining(['Variable "var_none" does not exist.', 'requiresLocation must be true or false.']),
    );
  });
});

describe('Generated app', () => {
  test('no policy: no location runtime, no gate, config says none', () => {
    const r = generate(undefined);
    expect(r.error && JSON.stringify(r.error.details || r.error.message)).toBeFalsy();
    expect(file(r, 'services/locationService.js')).toBeUndefined();
    expect(file(r, 'components/LocationGate.jsx')).toBeUndefined();
    expect(file(r, 'services/locationConfig.js')).toMatch(/"requirement": "none"/);
    expect(file(r, 'app/_layout.jsx')).not.toMatch(/Location/);
  });

  test('case 1 - all screens: the gate wraps every screen', () => {
    const r = generate(device({ requirement: 'allScreens' }));
    expect(r.error && JSON.stringify(r.error.details || r.error.message)).toBeFalsy();
    const layout = file(r, 'app/_layout.jsx');
    expect(layout).toMatch(/import LocationGate from '..\/components\/LocationGate';/);
    expect(layout).toMatch(/<LocationGate>[\s\S]*<Stack[\s\S]*<\/Stack>\s*<\/LocationGate>/);
    expect(file(r, 'services/locationService.js')).toBeDefined();
    expect(JSON.parse(file(r, 'package.json')).dependencies['expo-location']).toBe('~58.0.18');
    expect(JSON.parse(file(r, 'package.json')).dependencies['expo-task-manager']).toBeUndefined();
  });

  test('case 2 - selected screens: only screens with "Requires location" are listed', () => {
    const r = generate(device({ requirement: 'selectedScreens' }), { dutyRequiresLocation: true });
    expect(file(r, 'services/locationConfig.js')).toMatch(/LOCATION_ROUTES = \["duty"\]/);
    const none = generate(device({ requirement: 'selectedScreens' }));
    expect(none.warnings.join(' ')).toMatch(/no screen has "Requires location" turned on/);
  });

  test('case 3 - geofence: the sites procedure must be a registered operation; its parameters are mapped', () => {
    const policy = { requirement: 'allScreens', geofence: { enabled: true, operationId: GEO_OP, parameters: { EmpCode: 'userCode' } } };
    const r = generate(device(policy));
    expect(r.error && JSON.stringify(r.error.details || r.error.message)).toBeFalsy();
    const config = file(r, 'services/locationConfig.js');
    expect(config).toMatch(/"enabled": true/);
    expect(config).toMatch(/"EmpCode": "userCode"/);
    const blocked = generate(device(policy), { unregistered: true });
    expect(blocked.error.details.map((e) => e.message).join(' ')).toMatch(/Location & Tracking \(geofence\): Stored procedure "2:dbo.Attendance_Sites_sp" is not allowed for this project/);
  });

  test('case 4 - background vehicle tracking: task manager, buffer, Android foreground service and iOS background mode', () => {
    const policy = {
      requirement: 'none',
      tracking: { mode: 'both', background: true, intervalSeconds: 30, operationId: TRACK_OP, parameters: { EmpCode: 'userCode', TripID: 'tripId', PointsJson: 'pointsJson' } },
    };
    const r = generate(device(policy, { backgroundLocation: true }));
    expect(r.error && JSON.stringify(r.error.details || r.error.message)).toBeFalsy();
    const pkg = JSON.parse(file(r, 'package.json'));
    expect(pkg.dependencies).toMatchObject({ 'expo-task-manager': '~58.0.12', '@react-native-async-storage/async-storage': '2.2.0', 'expo-location': '~58.0.18' });
    const app = JSON.parse(file(r, 'app.json')).expo;
    const plugin = app.plugins.find((x) => Array.isArray(x) && x[0] === 'expo-location')[1];
    expect(plugin).toMatchObject({ isAndroidBackgroundLocationEnabled: true, isAndroidForegroundServiceEnabled: true, isIosBackgroundLocationEnabled: true });
    expect(app.android.permissions).toContain('ACCESS_BACKGROUND_LOCATION');
    // Tracking only: the runtime is imported, no screen gate.
    const layout = file(r, 'app/_layout.jsx');
    expect(layout).toMatch(/import '..\/services\/locationService';/);
    expect(layout).not.toMatch(/LocationGate/);
    expect(file(r, 'components/LocationGate.jsx')).toBeUndefined();
  });

  test('export refuses tracking without a procedure, or without the PointsJson mapping', () => {
    const noProc = generate(device({ tracking: { mode: 'trip' } }));
    expect(noProc.error.details.map((e) => e.message).join(' ')).toMatch(/Choose the stored procedure that receives the GPS points/);
    const noPoints = generate(device({ tracking: { mode: 'trip', operationId: TRACK_OP, parameters: { EmpCode: 'userCode' } } }));
    expect(noPoints.error.details.map((e) => e.message).join(' ')).toMatch(/GPS points \(JSON\)/);
  });
});
