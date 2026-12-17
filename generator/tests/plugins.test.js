'use strict';

/**
 * Plugins (Data > Plugins): a "Call plugin" step calls a device feature from the fixed catalogue; the project must
 * have turned the plugin on; the app gets the package, its app.json settings and only the adapters the screens call.
 */
const { parse } = require('@babel/parser');
const { validateDesign, generateProject, pluginCatalog } = require('../src');
const catalog = require('../src/catalog/componentCatalog.json');

const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
const design = (args = { plugin: 'imagePicker', method: 'takePhoto', inputs: { maxSize: 1024, includeBase64: true }, resultVariable: 'var_photo' }) => ({
  schemaVersion: '1.2',
  screen: { title: 'Home', routeName: 'home', isInitial: true, parameters: [] },
  components: [{ id: 'cmp_btnphoto', type: 'Button', name: 'photoButton', props: { text: 'Take photo' }, events: { onPress: 'wf_photo001' }, masterComponentId: masters.Button }],
  dataSources: [],
  workflows: [{ id: 'wf_photo001', name: 'Take photo', start: 'act_photo001', nodes: [{ id: 'act_photo001', action: 'CallPlugin', args }] }],
  variables: [{ id: 'var_photo', type: 'object', defaultValue: null }],
});
const generate = (d, plugins) =>
  generateProject({
    project: { projectId: 5, projectName: 'Plugins', currentVersion: '1.0.0', expoSlug: 'plugins', androidPackage: 'com.mobilecode.plugins', apiBaseUrlDev: 'https://api.example.com' },
    screens: [{ screenId: 1, screenName: 'Home', status: 'Active', designVersionNo: 1, design: d }],
    approvedComponents: approved,
    plugins,
  });
const file = (r, p) => (r.files.find((f) => f.path === p) || {}).content;
const details = (fn) => {
  try {
    fn();
    return [];
  } catch (e) {
    return (e.details || []).map((d) => d.message);
  }
};

describe('plugins', () => {
  test('validator: plugin, method and settings come from the catalogue', () => {
    expect(validateDesign(design()).errors).toEqual([]);
    const msgs = (args) => validateDesign(design(args)).errors.map((e) => e.message);
    expect(msgs({ plugin: 'flashlight', method: 'on' })).toEqual(['Choose a plugin (Data > Plugins lists them).']);
    expect(msgs({ plugin: 'imagePicker', method: 'scan' })).toEqual(['Image Picker: choose what to do (Take photo, Choose from gallery).']);
    expect(msgs({ plugin: 'imagePicker', method: 'takePhoto', inputs: { maxSize: 99999, quality: 'ultra', hack: 1 } })).toEqual([
      'Take photo: unknown setting "hack".',
      'Largest side (px): a whole number from 320 to 4096.',
      'Quality: one of low, medium, high.',
    ]);
    expect(msgs({ plugin: 'imagePicker', method: 'takePhoto', resultVariable: 'var_nothing' })).toEqual(['Variable "var_nothing" does not exist.']);
  });

  test('export stops when the project has not turned the plugin on', () => {
    expect(details(() => generate(design(), []))).toEqual(['Home: the plugin "Image Picker" is not turned on for this project (Data > Plugins).']);
  });

  test('the app gets the packages, the permission messages and only the adapters it calls', () => {
    const r = generate(design(), [{ key: 'imagePicker', settings: { cameraPermission: 'Allow BuildMate to photograph invoices.' } }]);
    const pkg = JSON.parse(file(r, 'package.json'));
    expect(pkg.dependencies).toMatchObject(pluginCatalog.PLUGINS.imagePicker.packages);
    const entry = JSON.parse(file(r, 'app.json')).expo.plugins.filter((p) => Array.isArray(p) && p[0] === 'expo-image-picker');
    expect(entry).toEqual([['expo-image-picker', { photosPermission: 'Allow $(PRODUCT_NAME) to attach photos from your gallery.', cameraPermission: 'Allow BuildMate to photograph invoices.', microphonePermission: false }]]);
    expect(file(r, 'services/plugins.js')).toContain("import * as imagePicker from './plugins/imagePicker';");
    expect(file(r, 'services/plugins/imagePicker.js')).toContain("from 'expo-image-picker'");
    expect(file(r, 'services/plugins/imagePicker.web.js')).toBeUndefined();
    expect(file(r, 'services/plugins.web.js')).toBeUndefined();
    expect(file(r, 'screens/home.logic.js')).toMatch(/step\(1, "CallPlugin", \{"inputs":\{"includeBase64":true,"maxSize":1024\},"method":"takePhoto","plugin":"imagePicker","resultVariable":"var_photo"\}/);
    expect(r.manifest.plugins).toEqual([{ key: 'imagePicker', methods: ['takePhoto'], packages: pluginCatalog.PLUGINS.imagePicker.packages }]);
    ['services/plugins.js', 'services/plugins/imagePicker.js', 'screens/home.logic.js'].forEach((p) => expect(() => parse(file(r, p), { sourceType: 'module', plugins: ['jsx'] })).not.toThrow());
  });

  test('gallery only: no camera permission; plugin turned on but not called: nothing added', () => {
    const r = generate(design({ plugin: 'imagePicker', method: 'pickImage', inputs: { multiple: true } }), [{ key: 'imagePicker', settings: {} }]);
    const entry = JSON.parse(file(r, 'app.json')).expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-image-picker');
    expect(entry[1].cameraPermission).toBe(false);
    const none = { ...design(), workflows: [], components: [{ id: 'cmp_btnphoto', type: 'Button', name: 'photoButton', props: { text: 'Hi' }, masterComponentId: masters.Button }] };
    const r2 = generate(none, [{ key: 'imagePicker', settings: {} }]);
    expect(JSON.parse(file(r2, 'package.json')).dependencies['expo-image-manipulator']).toBeUndefined();
    expect(file(r2, 'services/plugins/imagePicker.js')).toBeUndefined();
    expect(file(r2, 'services/plugins.js')).toContain('export const PLUGIN_ADAPTERS = {  };');
    expect(r2.manifest.plugins).toBeUndefined();
  });
});

describe('plugin catalogue and adapters', () => {
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, '../app-template/services/plugins');
  const exported = (file) => {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    return new Set([...src.matchAll(/export (?:async )?function (\w+)|export const (\w+) =/g)].map((m) => m[1] || m[2]));
  };
  const { PLUGINS, PLUGIN_KEYS } = pluginCatalog;
  // expo@58.0.17 bundledNativeModules.json
  const bundled = {'expo-image-picker': '~58.0.10', 'expo-image-manipulator': '~58.0.16', 'expo-document-picker': '~58.0.5', 'expo-print': '~58.0.9', 'expo-sharing': '~58.0.23', 'expo-media-library': '~58.0.14', 'expo-contacts': '~58.0.11', 'expo-local-authentication': '~58.0.3', 'expo-screen-capture': '~58.0.6', 'expo-device': '~58.0.5', 'expo-application': '~58.1.2', 'expo-network': '~58.0.5', 'expo-clipboard': '~58.0.4', 'expo-haptics': '~58.0.8', 'expo-keep-awake': '~58.0.4', 'expo-brightness': '~58.0.3', 'expo-calendar': '~58.0.8', 'expo-speech': '~58.0.4'};

  test.each(PLUGIN_KEYS)('%s: app and Studio adapters have every method; versions match Expo SDK 58', (key) => {
    const methods = Object.keys(PLUGINS[key].methods);
    const app = exported(`${key}.js`);
    const web = exported(`${key}.web.js`);
    methods.forEach((m) => {
      expect(app.has(m)).toBe(true);
      expect(web.has(m)).toBe(true);
    });
    Object.entries(PLUGINS[key].packages).forEach(([name, version]) => expect([name, version]).toEqual([name, bundled[name]]));
    expect(fs.readFileSync(path.join(__dirname, '../app-template/services/plugins.web.js'), 'utf8')).toContain(`import * as ${key} from './plugins/${key}';`);
    // Every app adapter parses; screen values go through the step's "values".
    expect(() => parse(fs.readFileSync(path.join(dir, `${key}.js`), 'utf8'), { sourceType: 'module', plugins: ['jsx'] })).not.toThrow();
  });
});

describe('screen values and Android permissions', () => {
  const step = (args) => ({ ...design(args) });
  test('value inputs: required, known, worked out at run time', () => {
    const msgs = (args) => validateDesign(step(args)).errors.map((e) => e.message);
    expect(msgs({ plugin: 'clipboard', method: 'copy' })).toEqual(['Copy text: "Text" is required.']);
    expect(msgs({ plugin: 'clipboard', method: 'copy', values: { text: { type: 'formula', expr: "'CPN-' + 1" } } })).toEqual([]);
    expect(msgs({ plugin: 'clipboard', method: 'copy', values: { text: 'x', html: 'y' } })).toEqual(['Copy text: unknown value "html".']);
    expect(msgs({ plugin: 'clipboard', method: 'copy', inputs: { text: 'x' } })).toEqual(['Copy text: unknown setting "text".', 'Copy text: "Text" is required.']);
  });

  test('blocked permissions: calendar, brightness, contacts writing; only adapters and helpers in use', () => {
    const d = {
      ...design(),
      workflows: [
        { id: 'wf_photo001', name: 'Plan', start: 'act_cal00001', nodes: [
          { id: 'act_cal00001', action: 'CallPlugin', args: { plugin: 'calendar', method: 'addEvent', values: { title: 'Site visit', start: '2026-12-10 10:30' } }, next: 'act_ctc00001' },
          { id: 'act_ctc00001', action: 'CallPlugin', args: { plugin: 'contacts', method: 'pickContact', resultVariable: 'var_photo' }, next: 'act_brt00001' },
          { id: 'act_brt00001', action: 'CallPlugin', args: { plugin: 'keepAwake', method: 'brightnessMax' } },
        ] },
      ],
    };
    const r = generate(d, [{ key: 'calendar' }, { key: 'contacts', settings: { contactsPermission: 'Allow to pick a referral.' } }, { key: 'keepAwake' }, { key: 'speech' }]);
    const app = JSON.parse(file(r, 'app.json')).expo;
    expect(app.android.blockedPermissions).toEqual(['android.permission.READ_CALENDAR', 'android.permission.WRITE_CALENDAR', 'android.permission.WRITE_CONTACTS', 'android.permission.WRITE_SETTINGS']);
    expect(app.plugins).toContainEqual(['expo-contacts', { contactsPermission: 'Allow to pick a referral.' }]);
    expect(file(r, 'services/plugins/dateValue.js')).toBeDefined();
    expect(file(r, 'services/plugins/speech.js')).toBeUndefined();
    expect(file(r, 'services/plugins.js')).toContain('export const PLUGIN_ADAPTERS = { calendar, contacts, keepAwake };');
    expect(JSON.parse(file(r, 'package.json')).dependencies['expo-speech']).toBeUndefined();
  });
});
