'use strict';

const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const { generateProject, buildZip, GenerationError, EXPO_DEPENDENCIES, MANIFEST_PATH, GENERATOR_VERSION } = require('../src');
const ROOT = `field-service-app-v1.0.0-gen${GENERATOR_VERSION}`;

const { withMasters } = require('./withMasters');
const demo = () => withMasters(JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../samples/demo-project.json'), 'utf8')));
const fileOf = (result, p) => result.files.find((f) => f.path === p);

describe('Deterministic Expo generator (FR-GEN)', () => {
  test('generates the expected Expo Router project layout', () => {
    const r = generateProject(demo());
    const paths = r.files.map((f) => f.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        'package.json',
        'app.json',
        'eas.json',
        'README.md',
        '.gitignore',
        MANIFEST_PATH,
        'app/_layout.jsx',
        'app/index.jsx',
        'app/work-orders.jsx',
        'app/order-details.jsx',
        'screens/work-orders.jsx',
        'screens/order-details.jsx',
        'screens/work-orders.logic.js',
        'screens/order-details.logic.js',
        'services/apiClient.js',
        'services/runtime.js',
        'theme/theme.js',
        'components/DataGrid.jsx',
        'components/DisplayField.jsx',
        'components/Button.jsx',
        'components/TextBox.jsx',
        'components/Container.jsx',
        'components/Columns.jsx',
      ]),
    );
    expect(paths).toEqual([...paths].sort((a, b) => a.localeCompare(b)));
  });

  test('AC-GEN-001: same input -> identical checksum and byte-identical ZIP', async () => {
    const a = generateProject(demo());
    const b = generateProject(demo());
    expect(a.checksum).toBe(b.checksum);
    expect(a.files).toEqual(b.files);
    const [za, zb] = await Promise.all([buildZip(a), buildZip(b)]);
    expect(Buffer.compare(za, zb)).toBe(0);
  });

  test('determinism does not depend on JSON key order or screen order', () => {
    const input = demo();
    const reordered = demo();
    reordered.screens.reverse();
    const shuffle = (o) =>
      Array.isArray(o)
        ? o.map(shuffle)
        : o && typeof o === 'object'
          ? Object.keys(o)
              .reverse()
              .reduce((acc, k) => {
                acc[k] = shuffle(o[k]);
                return acc;
              }, {})
          : o;
    reordered.project = shuffle(reordered.project);
    expect(generateProject(reordered).checksum).toBe(generateProject(input).checksum);
  });

  test('any design change changes the checksum', () => {
    const input = demo();
    input.screens[0].design.screen.title = 'Open Work Orders';
    expect(generateProject(input).checksum).not.toBe(generateProject(demo()).checksum);
  });

  test('package.json pins the Expo SDK 58 dependency set; cleartext plugin only for http base URLs', () => {
    const r = generateProject(demo());
    const pkg = JSON.parse(fileOf(r, 'package.json').content);
    Object.entries(EXPO_DEPENDENCIES).forEach(([name, version]) => expect(pkg.dependencies[name]).toBe(version));
    expect(pkg.main).toBe('expo-router/entry');
    expect(pkg.dependencies['expo-build-properties']).toBeDefined();

    const https = demo();
    https.project.apiBaseUrlDev = 'https://api.example.com';
    https.gateway.baseUrls.development = 'https://gateway.example.com';
    const pkg2 = JSON.parse(fileOf(generateProject(https), 'package.json').content);
    expect(pkg2.dependencies['expo-build-properties']).toBeUndefined();
  });

  test('app.json and eas.json carry settings, versions and an APK profile', () => {
    const r = generateProject(demo());
    const app = JSON.parse(fileOf(r, 'app.json').content).expo;
    expect(app).toMatchObject({ name: 'Field Service', slug: 'field-service-app', version: '1.0.0', android: { package: 'com.mobilecode.fieldservice' } });
    expect(app.extra.apiBaseUrls.development).toBe('http://192.168.1.10:4100');
    const eas = JSON.parse(fileOf(r, 'eas.json').content);
    expect(eas.build.preview.android.buildType).toBe('apk');
  });

  test('manifest lists generator, project, screen design versions and per-file hashes', () => {
    const r = generateProject(demo());
    const m = JSON.parse(fileOf(r, MANIFEST_PATH).content);
    expect(m.checksum).toBe(r.checksum);
    expect(m.expoSdk).toBe('58');
    expect(m.generator.version).toBe(GENERATOR_VERSION);
    expect(m.screens.map((s) => [s.routeName, s.designVersionNo, s.isInitial])).toEqual([
      ['field-dashboard', 1, false],
      ['inspection-form', 1, false],
      ['new-work-order', 1, false],
      ['order-details', 1, false],
      ['order-details-db', 1, false],
      ['parts-and-crew', 1, false],
      ['work-orders', 1, true],
      ['work-orders-db', 1, false],
    ]);
    expect(m.gatewayOperations).toEqual(['workorders.get', 'workorders.list']);
    expect(m.files.map((f) => f.path)).not.toContain(MANIFEST_PATH);
    expect(m.files).toHaveLength(r.files.length - 1);
  });

  test('index route redirects to the initial screen; layout registers every screen', () => {
    const r = generateProject(demo());
    expect(fileOf(r, 'app/index.jsx').content).toContain('<Redirect href="/work-orders" />');
    const layout = fileOf(r, 'app/_layout.jsx').content;
    expect(layout).toContain('name="work-orders"');
    expect(layout).toContain('name="order-details"');
  });

  test('actions compile to named functions with numbered steps through the shared runtime', () => {
    const r = generateProject(demo());
    const logic = fileOf(r, 'screens/work-orders.logic.js').content;
    expect(logic).toContain("import { startAction, FAILED } from '../services/steps';");
    expect(logic).toContain('export async function onOpenOrder(ctx)');
    // Each step: a comment in words, then the step by number (components and data calls by name).
    expect(logic).toContain('  // 2. Go to screen "order-details" with orderId = selectedOrderId\n');
    expect(logic).toContain('if ((await step(2, "Navigate", {"params":{"orderId":{"id":"var_selectedOrderId","type":"variable"}},"routeName":"order-details"})) === FAILED) return false;');
    // onError branch: the message step runs, then the action reports failure
    expect(logic).toMatch(/if \(\(await step\(1, "Refresh", \{"dataSourceId":"getWorkOrders"\}\)\) === FAILED\) \{\n {4}\/\/ It failed:\n {4}ok = false;\n {4}\/\/ 2\. Show a toast: "Could not refresh work orders\."/);
    const details = fileOf(r, 'screens/order-details.logic.js').content;
    expect(details).toContain('buildPath("/work-orders/{orderId}", { "orderId": ctx.params.orderId })');
  });

  test('FR-GEN-005: no secrets in output; a secret-like value aborts generation', () => {
    const input = demo();
    input.screens[1].design.components[1].props.text = 'password=hunter2';
    expect(() => generateProject(input)).toThrow(GenerationError);
  });

  test('unsupported features fail with clear, located messages (no silent omission)', () => {
    const input = demo();
    input.screens[0].design.components.push({ id: 'cmp_map00001', type: 'Map', name: 'siteMap', props: {} });
    const last = input.screens[0].design.components.length - 1;
    try {
      generateProject(input);
      throw new Error('expected failure');
    } catch (err) {
      expect(err).toBeInstanceOf(GenerationError);
      expect(err.details[0]).toMatchObject({ field: `/screens/2/components/${last}/type` });
      expect(err.details[0].message).toMatch(/Phase 5/);
    }

    const gw = demo();
    gw.screens[0].design.dataSources[0] = { ...gw.screens[0].design.dataSources[0], kind: 'gateway', operationId: 'workorders.unknown', outputs: [] };
    delete gw.screens[0].design.dataSources[0].path;
    delete gw.screens[0].design.dataSources[0].method;
    try {
      generateProject(gw);
      throw new Error('expected failure');
    } catch (err) {
      expect(err.details.find((d) => /operationId$/.test(d.field)).message).toMatch(/"workorders.unknown" is not registered/);
    }
  });

  test('screens without a design or Inactive screens are skipped with warnings; nothing to generate is an error', () => {
    const input = demo();
    input.screens.push({ screenId: 9, screenName: 'Settings', status: 'Active', designVersionNo: null, design: null });
    input.screens.push({ screenId: 10, screenName: 'Old', status: 'Inactive', designVersionNo: 1, design: input.screens[1].design });
    const r = generateProject(input);
    expect(r.warnings.join(' ')).toMatch(/Settings.*no saved design/);
    expect(r.warnings.join(' ')).toMatch(/Old.*Inactive/);

    expect(() => generateProject({ project: demo().project, screens: [] })).toThrow(GenerationError);
  });

  test('invalid project settings are rejected', () => {
    const input = demo();
    input.project.androidPackage = 'Field Service';
    input.project.apiBaseUrlDev = 'http://user:pass@host:4100';
    try {
      generateProject(input);
      throw new Error('expected failure');
    } catch (err) {
      expect(err.details.map((d) => d.field)).toEqual(expect.arrayContaining(['/project/androidPackage', '/project/apiBaseUrlDev']));
    }
  });

  test('ZIP contains every file under one root folder', async () => {
    const r = generateProject(demo());
    const zip = await JSZip.loadAsync(await buildZip(r));
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
    expect(names).toHaveLength(r.files.length);
    expect(names.every((n) => n.startsWith(`${ROOT}/`))).toBe(true);
    expect(await zip.file(`${ROOT}/app/work-orders.jsx`).async('string')).toBe(fileOf(r, 'app/work-orders.jsx').content);
  });
});

describe('export check lists every blocking issue at once', () => {
  test('missing initial screen and not-yet-generated components are reported together', () => {
    const { generateProject } = require('../src/generator/projectGenerator');
    const project = JSON.parse(JSON.stringify(require('../../samples/demo-project.json')));
    project.screens.forEach((s) => {
      if (s.design) s.design.screen.isInitial = false;
    });
    const target = project.screens.find((s) => s.design);
    target.design.components.push({ id: 'cmp_mappend1', type: 'Map', name: 'siteMap', props: {}, common: {} });
    let err;
    try {
      generateProject(project);
    } catch (e) {
      err = e;
    }
    expect(err).toBeDefined();
    const messages = err.details.map((d) => d.message).join('\n');
    expect(messages).toMatch(/initial screen/);
    expect(messages).toMatch(/react-native-maps\) is planned for Phase 5/);
    expect(err.details.find((d) => /Phase 5/.test(d.message)).field).toMatch(/^\/screens\/\d+\/components\/\d+\/type$/);
  });
});

describe('Gateway data sources (Phase 3, generator 0.3.0)', () => {
  const ds = (r, name) => {
    const route = name.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
    return fileOf(r, `screens/${route}.logic.js`).content;
  };

  test('gateway sources call the registered operation by identifier and map result sets / JSON columns', () => {
    const r = generateProject(demo());
    const list = ds(r, 'workOrdersDb');
    expect(list).toMatch(/import \{ gatewayRequest \} from '\.\.\/services\/apiClient';/);
    expect(list).toMatch(/gatewayRequest\("workorders\.list", \{ "Status": c\.statusFilter\?\.value \}/);
    // Each output: [component name, property, which result] (dataLoader puts it on the component).
    expect(list).toContain('["ordersGrid", "rows", {"path":"$","resultSet":0}],');
    expect(list).toContain('["openOrders", "value", {"jsonColumn":"Summary","path":"$.totals.open","resultSet":1}],');
    expect(list).not.toMatch(/apiRequest|password|Server=/i);
    const details = ds(r, 'orderDetailsDb');
    expect(details).toMatch(/gatewayRequest\("workorders\.get", \{ "OrderID": ctx\.params\.orderId \}/);
  });

  test('app.json carries the public gateway URLs; nothing secret is generated', () => {
    const r = generateProject(demo());
    const app = JSON.parse(fileOf(r, 'app.json').content).expo;
    expect(app.extra.gatewayBaseUrls).toEqual({ development: 'http://192.168.1.10:4000', testing: null });
    expect(r.warnings.join('\n')).toMatch(/not registered for Testing/);
  });

  test('projects without gateway sources do not get gateway settings', () => {
    const input = demo();
    input.screens = input.screens.filter((s) => !/SQL/.test(s.screenName));
    const r = generateProject(input);
    expect(JSON.parse(fileOf(r, 'app.json').content).expo.extra.gatewayBaseUrls).toBeUndefined();
    expect(JSON.parse(fileOf(r, MANIFEST_PATH).content).gatewayOperations).toBeUndefined();
  });

  const failureOf = (input) => {
    try {
      generateProject(input);
    } catch (err) {
      return err;
    }
    throw new Error('expected failure');
  };

  test('export requires the Anonymous role on the Development registration (apps have no sign-in until OD-04)', () => {
    const input = demo();
    input.gateway.operations.find((o) => o.operationKey === 'workorders.get').allowedRoles = ['Developer'];
    const err = failureOf(input);
    expect(err.details.map((d) => d.message).join('\n')).toMatch(/Allow the Anonymous role on "workorders.get"/);
    expect(err.details[0].field).toBe('/screens/6/dataSources/0/operationId');
  });

  test('inputs, result sets and JSON columns must exist in the registered operation', () => {
    const input = demo();
    const design = input.screens.find((s) => s.screenId === 5).design;
    design.dataSources[0].inputs.push({ param: 'Nope', from: { type: 'component', id: 'cmp_wfltr001', property: 'value' } });
    design.dataSources[0].outputs[1].resultSet = 4;
    design.dataSources[0].outputs[2].jsonColumn = 'GeneratedUtc';
    const fields = failureOf(input).details.map((d) => d.field);
    expect(fields).toEqual(
      expect.arrayContaining([
        '/screens/5/dataSources/0/inputs/1/param',
        '/screens/5/dataSources/0/outputs/1/resultSet',
        '/screens/5/dataSources/0/outputs/2/jsonColumn',
      ]),
    );
  });

  test('a missing public gateway URL stops the export', () => {
    const input = demo();
    input.gateway.baseUrls.development = null;
    expect(failureOf(input).details.some((d) => d.field === '/gateway/baseUrls/development')).toBe(true);
  });

  test('output stays deterministic with gateway sources', () => {
    expect(generateProject(demo()).checksum).toBe(generateProject(demo()).checksum);
  });
});

describe('CR-002 components (generator 0.4.0)', () => {
  const r = generateProject(demo());
  const file = (p) => fileOf(r, p).content;

  test('the screen uses the reusable components (renamed where React Native has the same name)', () => {
    const screen = file('screens/field-dashboard.jsx');
    [
      'TextBlock',
      'MetricCard',
      'Chart',
      'ProgressBar',
      'Divider',
      'SearchBox',
      'RadioGroup',
      'Checkbox',
      'ToggleSwitch',
      'ImageView',
      'Icon',
      'Button',
      'PopupModal',
    ].forEach((t) => expect(screen).toMatch(new RegExp(`import ${t} from '../components/${t}';`)));
    expect(screen).not.toMatch(/defaultValue=/); // design-only: initial values live in the store
    expect(screen).toMatch(/<PopupModal[\s\S]*open=\{c\.detailsModal\.open\}/);
    expect(screen).toMatch(/onClose=\{\(\) => \{\s*set\("detailsModal", 'open', false\);/);
    expect(screen).toMatch(/onSearch=\{\(event\) => logic\.onSearchJobs/);
    ['TextBlock', 'ToggleSwitch', 'ImageView', 'PopupModal', 'Chart', 'MetricCard', 'Icon'].forEach((t) =>
      expect(fileOf(r, `components/${t}.jsx`)).toBeDefined(),
    );
  });

  test('inputs keep their values in the store with their defaults', () => {
    const logic = file('screens/field-dashboard.logic.js');
    expect(logic).toContain('cmp_swt00001: {"error":null,"value":true}, // onDuty');
    expect(logic).toContain('cmp_chk00001: {"error":null,"value":false}, // notifyCustomer');
    expect(logic).toContain('cmp_radio001: {"error":null,"value":"normal"}, // priority');
    expect(logic).toContain('cmp_modal001: {"open":false}, // detailsModal');
  });

  test('OpenModal / CloseModal set the modal open state', () => {
    const logic = file('screens/field-dashboard.logic.js');
    expect(logic).toContain('step(1, "OpenModal", {"modal":"detailsModal"})');
    expect(logic).toContain('step(1, "CloseModal", {"modal":"detailsModal"})');
  });

  test('only the icons the app uses are embedded, as SVG paths', () => {
    const icons = file('services/icons.js');
    const names = Object.keys(JSON.parse(icons.match(/const ICONS = (\{[\s\S]*?\});\n/)[1]));
    expect(names).toEqual(
      [
        'arrow-down-right',
        'arrow-up-right',
        'clipboard-check',
        'currency-rupee',
        'eye',
        'image',
        'info-circle-fill',
        'search',
        'x-circle-fill',
        'x-lg',
        // Phase 4: Date Picker, File Upload, editable grid, Create button
        'arrow-counterclockwise',
        'calendar-event',
        'check-circle',
        'check-lg',
        'clock',
        'cloud-arrow-up',
        'exclamation-circle',
        'file-earmark',
        'pencil',
        'plus-lg',
        'trash',
      ].sort(),
    );
    expect(icons).toMatch(/"d": "M/);
    expect(JSON.parse(file('package.json')).dependencies['react-native-svg']).toBe('15.16.0');
  });

  test('a project without CR-002 components still gets an (empty) icon map and stays deterministic', () => {
    const input = demo();
    input.screens = input.screens.filter((s) => s.screenId === 2 || s.screenId === 3);
    // without the Phase 4 screens, drop the buttons that open them
    const wo = input.screens[0].design;
    wo.components = wo.components.filter((c) => c.id !== 'cmp_wonav001');
    wo.workflows = wo.workflows.filter((w) => !['wf_new00001', 'wf_parts001'].includes(w.id));
    const out = generateProject(input);
    expect(fileOf(out, 'services/icons.js').content).toMatch(/const ICONS = \{\};/);
    expect(generateProject(input).checksum).toBe(out.checksum);
  });
});

describe('Generated mobile gateway project context', () => {
  test('embeds project identity and supplies it on gateway requests', () => {
    const result = generateProject(demo());
    const config = JSON.parse(fileOf(result, 'app.json').content);
    const client = fileOf(result, 'services/apiClient.js').content;
    expect(config.expo.extra.mobileCode.projectId).toBeGreaterThan(0);
    expect(client).toContain('projectId: generatedProjectId, parameters');
    expect(client).toContain('Application configuration is incomplete');
  });
});
