'use strict';

/**
 * Map: markers from a stored procedure (or the design-time sample), the region that shows them, the Studio's tile
 * maths, and the generated app (react-native-maps, Google provider, events, packages, permissions).
 */
const { parse } = require('@babel/parser');
const { validateDesign } = require('../src');
const { generateProject } = require('../src/generator/projectGenerator');
const { loadTemplateModule } = require('../src/shared/templateModule');
const catalog = require('../src/catalog/componentCatalog.json');

const geo = loadTemplateModule('mapGeo.js');
const { EVENT_PROPS, RN_COMPONENT } = loadTemplateModule('shared/screenRules.js');

/** Packages imported by the map screen's code that package.json does not install (Expo's bundling would fail). */
function missingPackages(result) {
  const deps = JSON.parse(result.files.find((f) => f.path === 'package.json').content).dependencies;
  const missing = new Set();
  result.files
    // The screens and the map's own files (unused template components are never bundled).
    .filter((f) => /^screens\/.*\.jsx?$/.test(f.path) || ['components/MapView.jsx', 'services/mapGeo.js'].includes(f.path))
    .forEach((f) => {
      for (const m of f.content.matchAll(/(?:^|\n)\s*import[^'"]*['"]([^'"./][^'"]*)['"]/g)) {
        const name = m[1].startsWith('@') ? m[1].split('/').slice(0, 2).join('/') : m[1].split('/')[0];
        if (!deps[name]) missing.add(`${f.path}: ${name}`);
      }
    });
  return [...missing];
}

const ROWS = [
  { SiteName: 'Head office', Lat: '13.0604', Lng: '80.2496', Area: 'Anna Salai', Tone: 'blue' },
  { SiteName: 'Warehouse', Lat: 13.1143, Lng: 80.1548, Area: 'Ambattur', Tone: '#00AA55' },
  { SiteName: 'No position', Lat: null, Lng: 80.2 },
  { SiteName: 'Bad', Lat: 123, Lng: 80.2 },
];

describe('Map helpers', () => {
  test('rows -> markers with any column names (any case); rows without a valid position are left out', () => {
    const m = geo.readMarkers(ROWS, { lat: 'lat', lng: 'LNG', title: 'SiteName', subtitle: 'Area', colour: 'Tone' });
    expect(m.map((x) => [x.title, x.latitude, x.longitude, x.subtitle, x.colour])).toEqual([
      ['Head office', 13.0604, 80.2496, 'Anna Salai', '#1a73e8'],
      ['Warehouse', 13.1143, 80.1548, 'Ambattur', '#00aa55'],
    ]);
    expect(m[1].row).toBe(ROWS[1]); // onMarkerPress gives the procedure's row
    expect(geo.readMarkers({ items: [{ Latitude: 1, Longitude: 2 }] })).toHaveLength(1);
    expect(geo.readMarkers(undefined)).toEqual([]);
  });

  test('opening region: around the markers, or the set centre and zoom', () => {
    const m = geo.readMarkers(ROWS, { lat: 'Lat', lng: 'Lng' });
    const r = geo.initialRegion({ markers: m, fit: true });
    expect(r.latitude).toBeCloseTo(13.08735, 4);
    expect(r.longitude).toBeCloseTo(80.2022, 4);
    expect(r.latitudeDelta).toBeGreaterThan(0.0539);
    expect(geo.initialRegion({ markers: m, fit: false, latitude: 11, longitude: 77, zoom: 10 })).toEqual({ latitude: 11, longitude: 77, latitudeDelta: 360 / 1024, longitudeDelta: 360 / 1024 });
    expect(geo.initialRegion({ markers: [], fit: true }).latitude).toBe(13.0827); // no markers: default centre
    // One marker alone: a street-level view, not a zero-size region.
    expect(geo.initialRegion({ markers: m.slice(0, 1) }).latitudeDelta).toBe(0.01);
  });

  test('Studio tiles: projection round trip, the view contains the markers, tiles cover the view', () => {
    const p = geo.project(13.0827, 80.2707, 12);
    const back = geo.unproject(p.x, p.y, 12);
    expect(back.latitude).toBeCloseTo(13.0827, 6);
    expect(back.longitude).toBeCloseTo(80.2707, 6);
    const region = geo.initialRegion({ markers: geo.readMarkers(ROWS, { lat: 'Lat', lng: 'Lng' }) });
    const zoom = geo.zoomForRegion(region, 320, 280);
    expect(zoom).toBe(11); // the two sites are ~0.13° apart: 12 would need about 390 px
    const view = { latitude: region.latitude, longitude: region.longitude, zoom, width: 320, height: 280 };
    const pos = geo.toView({ latitude: 13.1143, longitude: 80.1548 }, view);
    expect(pos.left).toBeGreaterThan(0);
    expect(pos.left).toBeLessThan(320);
    expect(pos.top).toBeGreaterThan(0);
    expect(pos.top).toBeLessThan(280);
    const tap = geo.fromView(pos.left, pos.top, view);
    expect(tap.latitude).toBeCloseTo(13.1143, 6);
    const tiles = geo.tilesFor(view);
    expect(tiles.length).toBeGreaterThanOrEqual(4);
    expect(Math.min(...tiles.map((t) => t.left))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map((t) => t.left + 256))).toBeGreaterThanOrEqual(320);
  });

  test('marker colours by name or #RRGGBB', () => {
    expect(['Red', 'green', '#ABCDEF', 'nonsense', ''].map((c) => geo.markerColour(c))).toEqual(['#d93025', '#188038', '#abcdef', '#d93025', '#d93025']);
  });
});

const design = (props = {}) => ({
  schemaVersion: '1.2',
  screen: { title: 'Sites', routeName: 'sites', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
  variables: [],
  dataSources: [],
  components: [{ id: 'cmp_map00001', type: 'Map', name: 'siteMap', masterComponentId: 1, props: { markers: ROWS, latitudeField: 'Lat', longitudeField: 'Lng', titleField: 'SiteName', ...props }, events: { onMarkerPress: 'wf_open0001', onMapPress: 'wf_pick0001' } }],
  workflows: [
    { id: 'wf_open0001', name: 'Open site', start: 'act_msg00001', nodes: [{ id: 'act_msg00001', action: 'ShowMessage', args: { kind: 'toast', message: 'Site' } }] },
    { id: 'wf_pick0001', name: 'Pick point', start: 'act_msg00002', nodes: [{ id: 'act_msg00002', action: 'ShowMessage', args: { kind: 'toast', message: 'Point' } }] },
  ],
});
const generate = (d, permissions = {}) =>
  generateProject({
    project: { projectId: 91, projectName: 'Sites', currentVersion: '1.0.0', expoSlug: 'sites', androidPackage: 'com.mobilecode.sites', apiBaseUrlDev: 'https://api.example.com', deviceSettings: { permissions } },
    screens: [{ screenId: 1, screenName: 'Sites', status: 'Active', designVersionNo: 1, design: d }],
    gateway: { operations: [] },
    approvedComponents: [{ ComponentID: 1, AdapterKey: 'Map', PublishStatus: 'Published', SourceType: 'BuiltIn' }],
  });

describe('Map in the designer and the generated app', () => {
  test('catalog: an advanced, generated component with marker columns and two events', () => {
    expect(catalog.components.Map).toMatchObject({ generated: true, group: 'Advanced Components', events: ['onMarkerPress', 'onMapPress'] });
    expect(catalog.components.Map.props.map((p) => p.key)).toEqual(
      expect.arrayContaining(['markers', 'latitudeField', 'longitudeField', 'titleField', 'subtitleField', 'colorField', 'fitToMarkers', 'latitude', 'longitude', 'zoom', 'showUserLocation', 'mapType', 'height']),
    );
    expect(EVENT_PROPS.Map).toEqual({ onMarkerPress: 'onMarkerPress', onMapPress: 'onMapPress' });
    expect(RN_COMPONENT.Map).toBe('MapView');
  });

  test('valid design; generated screen uses MapView with both events; Google map file, packages; Studio twin not copied', () => {
    expect(validateDesign(design()).errors).toEqual([]);
    const r = generate(design());
    const file = (p) => (r.files.find((f) => f.path === p) || {}).content;
    const screen = file('screens/sites.jsx');
    expect(screen).toMatch(/import MapView from '\.\.\/components\/MapView'/);
    expect(screen).toMatch(/<MapView[\s\S]*onMapPress=\{\(event\) => logic\.\w+\(\{ \.\.\.ctx, event: event \|\| \{\} \}\)\}/);
    expect(screen).toMatch(/onMarkerPress=\{\(event\) => logic\.\w+\(/);
    expect(screen).not.toMatch(/import Map from/); // would hide JavaScript's Map
    expect(() => parse(screen, { sourceType: 'module', plugins: ['jsx'] })).not.toThrow();
    expect(file('components/MapView.jsx')).toMatch(/PROVIDER_GOOGLE/);
    expect(file('services/mapGeo.js')).toBeTruthy();
    expect(file('components/MapView.web.jsx')).toBeUndefined();
    const pkg = JSON.parse(file('package.json'));
    expect(pkg.dependencies).toMatchObject({ 'react-native-maps': '1.29.11', 'expo-location': '~58.0.18' });
    expect(missingPackages(r)).toEqual([]);
    // No key in the source: the Studio adds GOOGLE_MAPS_API_KEY at build time.
    expect(JSON.stringify(JSON.parse(file('app.json')))).not.toMatch(/googleMaps/);
  });

  test('a project without a map gets neither the files nor the package', () => {
    const d = design();
    d.components = [{ id: 'cmp_text0001', type: 'Text', name: 'hello', masterComponentId: 1, props: { text: 'Hi' } }];
    d.workflows = [];
    const r = generateProject({
      project: { projectId: 92, projectName: 'Plain', currentVersion: '1.0.0', expoSlug: 'plain', androidPackage: 'com.mobilecode.plain', apiBaseUrlDev: 'https://api.example.com', deviceSettings: { permissions: {} } },
      screens: [{ screenId: 1, screenName: 'Plain', status: 'Active', designVersionNo: 1, design: d }],
      gateway: { operations: [] },
      approvedComponents: [{ ComponentID: 1, AdapterKey: 'Text', PublishStatus: 'Published', SourceType: 'BuiltIn' }],
    });
    expect(r.files.some((f) => /MapView|mapGeo/.test(f.path))).toBe(false);
    expect(JSON.parse(r.files.find((f) => f.path === 'package.json').content).dependencies['react-native-maps']).toBeUndefined();
  });

  test('"Show my location": location permission plugin, and a warning when the permission is off', () => {
    const r = generate(design({ showUserLocation: true }));
    const app = JSON.parse(r.files.find((f) => f.path === 'app.json').content);
    expect(app.expo.plugins.some((p) => Array.isArray(p) && p[0] === 'expo-location')).toBe(true);
    expect(r.warnings.join('\n')).toMatch(/Map shows the user location: enable the location permission/);
    expect(generate(design({ showUserLocation: true }), { location: true }).warnings.join('\n')).not.toMatch(/Map shows the user location/);
  });
});
