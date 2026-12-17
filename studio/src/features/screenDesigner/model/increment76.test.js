import { describe, expect, test } from 'vitest';
import { runAction } from '@app-template/services/actions';
import { buildParameters, checkInside, distanceMeters, parseSites, routeNeedsLocation, takeBatch, toPoint } from '@app-template/services/locationLogic';
import { locationPolicyTodo } from '@app-template/shared/locationPolicy';
import { addStep, createWorkflow, edgesFor, stepSummary } from './workflowOps';
import { withLocationPermissions } from '../../projects/locationSettings';

const OFFICE = { siteName: 'Chennai Office', latitude: 13.0827, longitude: 80.2707, radiusMeters: 150 };

describe('Location logic (shared by app and Preview)', () => {
  test('distance and geofence check, with GPS accuracy as tolerance', () => {
    expect(Math.round(distanceMeters({ latitude: 13.0827, longitude: 80.2707 }, { latitude: 13.0836, longitude: 80.2707 }))).toBe(100);
    expect(checkInside({ latitude: 13.0836, longitude: 80.2707, accuracy: 10 }, [OFFICE])).toMatchObject({ inside: true, distanceMeters: 100 });
    // 200 m away: outside 150 m, but inside with 60 m accuracy tolerance.
    expect(checkInside({ latitude: 13.0845, longitude: 80.2707, accuracy: 5 }, [OFFICE]).inside).toBe(false);
    expect(checkInside({ latitude: 13.0845, longitude: 80.2707, accuracy: 60 }, [OFFICE]).inside).toBe(true);
    expect(checkInside({ latitude: 13.0827, longitude: 80.2707 }, []).inside).toBe(false);
  });

  test('sites from the procedure: column names in any case, default radius, bad rows skipped', () => {
    const response = { resultSets: [{ rows: [{ SITENAME: 'A', Lat: '13.1', Lng: '80.2' }, { Name: 'B', Latitude: 13, Longitude: 80, RadiusMeters: 300 }, { SiteName: 'Bad', Latitude: 'x' }] }] };
    expect(parseSites(response)).toEqual([
      { siteName: 'A', latitude: 13.1, longitude: 80.2, radiusMeters: 100 },
      { siteName: 'B', latitude: 13, longitude: 80, radiusMeters: 300 },
    ]);
  });

  test('which routes need location; points and batches; only mapped parameters are sent', () => {
    expect(routeNeedsLocation({ requirement: 'allScreens' }, 'home')).toBe(true);
    expect(routeNeedsLocation({ requirement: 'allScreens' }, 'index')).toBe(false);
    expect(routeNeedsLocation({ requirement: 'selectedScreens' }, 'home', ['duty'])).toBe(false);
    expect(routeNeedsLocation({ requirement: 'selectedScreens' }, 'duty', ['duty'])).toBe(true);
    const point = toPoint({ latitude: 13.08271234, longitude: 80.2707, accuracy: 7.25, speed: null }, Date.UTC(2026, 9, 30), { tripId: 'T1' });
    expect(point).toMatchObject({ latitude: 13.082712, accuracy: 7.3, speed: null, tripId: 'T1', capturedAt: '2026-10-30T00:00:00.000Z', background: false });
    const pts = Array.from({ length: 5 }, (_, i) => i);
    expect(takeBatch(pts, { batchSize: 3, flushMinutes: 5, lastFlushAt: Date.now() })).toEqual([0, 1, 2]);
    expect(takeBatch([0], { batchSize: 3, flushMinutes: 5, lastFlushAt: Date.now() })).toEqual([]);
    expect(takeBatch([0], { batchSize: 3, flushMinutes: 5, lastFlushAt: Date.now() - 6 * 60000 })).toEqual([0]);
    expect(buildParameters({ EmpCode: 'userCode', PointsJson: 'pointsJson' }, { userCode: 'E1', pointsJson: '[]', tripId: 'T1' })).toEqual({ EmpCode: 'E1', PointsJson: '[]' });
  });
});

/** A host recording messages and variables, with a location service answering `location`. */
function fakeHost(location) {
  const messages = [];
  const vars = {};
  const trips = [];
  return {
    messages,
    vars,
    trips,
    host: {
      showMessage: async (m) => messages.push(m),
      setVariable: (id, v) => (vars[id] = v),
      getVariable: (id) => vars[id],
      read: () => undefined,
      ...(location
        ? {
            checkLocation: async () => location,
            startTrip: async (id) => trips.push(['start', id]),
            stopTrip: async () => trips.push(['stop']),
          }
        : {}),
    },
  };
}

describe('Location steps', () => {
  test('Check location inside: saves the values and continues', async () => {
    const f = fakeHost({ ok: true, latitude: 13.08, longitude: 80.27, accuracy: 8, siteName: 'Chennai Office' });
    const args = { latitudeVariable: 'var_lat', longitudeVariable: 'var_lng', siteVariable: 'var_site' };
    expect(await runAction('CheckLocation', args, { host: f.host })).toBe('next');
    expect(f.vars).toEqual({ var_lat: 13.08, var_lng: 80.27, var_site: 'Chennai Office' });
    expect(f.messages).toEqual([]);
  });

  test('Check location outside: shows the reason and takes "If outside / off"', async () => {
    const f = fakeHost({ ok: false, reason: 'You are outside the approved area.', latitude: 13.2 });
    const ctx = { host: f.host };
    expect(await runAction('CheckLocation', {}, ctx)).toBe('onError');
    expect(ctx.lastError.message).toBe('You are outside the approved area.');
    expect(f.messages[0]).toMatchObject({ kind: 'alert', message: 'You are outside the approved area.' });
    const quiet = fakeHost({ ok: false, reason: 'x' });
    await runAction('CheckLocation', { showMessage: false }, { host: quiet.host });
    expect(quiet.messages).toEqual([]);
  });

  test('Start / Stop trip pass the trip ID; without the location runtime they fail clearly', async () => {
    const f = fakeHost({ ok: true });
    expect(await runAction('StartTrip', { tripId: { type: 'formula', expr: '"TRIP-7"' } }, { host: f.host })).toBe('next');
    expect(await runAction('StopTrip', {}, { host: f.host })).toBe('next');
    expect(f.trips).toEqual([['start', 'TRIP-7'], ['stop']]);
    const off = fakeHost(null);
    const ctx = { host: off.host };
    expect(await runAction('StartTrip', {}, ctx)).toBe('onError');
    expect(ctx.lastError.message).toMatch(/Location & Tracking/);
  });

  test('Save login session passes the user code', async () => {
    const saved = [];
    const host = { saveSession: async (...a) => saved.push(a) };
    await runAction('SaveSession', { token: 'tok', userCode: { type: 'formula', expr: '"E1001"' } }, { host });
    await runAction('SaveSession', { token: 'tok2' }, { host });
    expect(saved).toEqual([
      ['tok', 'E1001'],
      ['tok2', undefined],
    ]);
  });

  test('in the Actions editor: defaults, edges and summaries', () => {
    const d = { schemaVersion: '1.2', screen: { title: 'S', routeName: 's', parameters: [] }, components: [], dataSources: [], workflows: [], variables: [] };
    const wf = createWorkflow(d, 'Punch in');
    const r = addStep(wf.design, wf.workflowId, 'CheckLocation', null, 'next');
    const node = r.design.workflows[0].nodes.find((n) => n.id === r.nodeId);
    expect(node.args).toEqual({ requireInside: true, showMessage: true });
    expect(edgesFor('CheckLocation').map((e) => e.label)).toEqual(['If location OK', 'If outside / off']);
    expect(stepSummary(node, r.design)).toBe('GPS position inside approved area');
    expect(stepSummary({ action: 'StartTrip', args: {} }, d)).toBe('Trip ID generated on the phone');
  });
});

describe('Project settings', () => {
  test('a location policy switches on the permissions it needs, with default explanations', () => {
    const form = { permissions: { location: false, backgroundLocation: false }, reasons: {}, locationPolicy: { tracking: { mode: 'always', background: true } } };
    const out = withLocationPermissions(form);
    expect(out.permissions).toMatchObject({ location: true, backgroundLocation: true });
    expect(out.reasons.backgroundLocation).toMatch(/trip and vehicle tracking/);
    expect(withLocationPermissions({ permissions: {}, reasons: {} })).toEqual({ permissions: {}, reasons: {} });
    expect(locationPolicyTodo(out.locationPolicy)).toEqual(['Choose the tracking stored procedure.']);
  });
});
