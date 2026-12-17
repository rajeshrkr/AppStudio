'use strict';

/**
 * App log in every generated app: errors that never reach the Studio server (offline, time-out, crash, screen error)
 * are kept on the phone and sent later to /api/app/<projectId>/logs. Same for Direct SP and Generic API projects.
 */
const { parse } = require('@babel/parser');
const { generateProject } = require('../src/generator/projectGenerator');

const design = {
  schemaVersion: '1.2',
  screen: { title: 'Permits', routeName: 'permits', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
  variables: [],
  dataSources: [],
  components: [{ id: 'cmp_text0001', type: 'Text', name: 'hello', masterComponentId: 1, props: { text: 'Hi' } }],
  workflows: [],
};
const result = generateProject({
  project: { projectId: 41, projectName: 'Permits', currentVersion: '1.0.0', expoSlug: 'permits', androidPackage: 'com.tet.permits', apiBaseUrlDev: 'https://api.example.com', deviceSettings: { permissions: {} } },
  screens: [{ screenId: 1, screenName: 'Permits', status: 'Active', designVersionNo: 1, design }],
  gateway: { operations: [] },
  approvedComponents: [{ ComponentID: 1, AdapterKey: 'Text', PublishStatus: 'Published', SourceType: 'BuiltIn' }],
});
const file = (p) => (result.files.find((f) => f.path === p) || {}).content;
const parses = (code) => parse(code, { sourceType: 'module', plugins: ['jsx'] });

describe('App log in generated apps', () => {
  test('the app carries the log service and its storage; the Studio-only twin is not copied', () => {
    expect(file('services/appLog.js')).toMatch(/\/api\/app\/\$\{projectId\}\/logs/);
    expect(file('services/appLogStore.js')).toMatch(/from 'expo-file-system'/);
    expect(file('services/appLogStore.web.js')).toBeUndefined();
    expect(JSON.parse(file('package.json')).dependencies['expo-file-system']).toBe('~58.0.10');
    ['services/appLog.js', 'services/appLogStore.js', 'services/apiClient.js'].forEach((p) => expect(() => parses(file(p))).not.toThrow());
  });

  test('root layout: starts the log, follows the screen, and shows a logged error screen with a reference', () => {
    const layout = file('app/_layout.jsx');
    expect(() => parses(layout)).not.toThrow();
    expect(layout).toMatch(/import \{ logAppError, setLogScreen, startAppLog \} from '\.\.\/services\/appLog'/);
    expect(layout).toMatch(/useEffect\(\(\) => startAppLog\(\), \[\]\)/);
    expect(layout).toMatch(/setLogScreen\(pathname\)/);
    expect(layout).toMatch(/export function ErrorBoundary\(\{ error, retry \}\)/);
    expect(layout).toMatch(/type: 'screen-error'/);
    expect(layout).toMatch(/Reference: /);
  });

  test('a call that never reaches the server is logged and its message carries the Ref', () => {
    const client = file('services/apiClient.js');
    expect(client).toMatch(/import \{ logAppError \} from '\.\/appLog'/);
    expect(client).toMatch(/logAppError\(\{ type: kind, message, path: safePath/);
    expect(client).toMatch(/\(Ref: \$\{ref\}\)/);
  });

  test('nothing sensitive is sent: no parameters, values or tokens in an entry', () => {
    const log = file('services/appLog.js');
    const item = log.slice(log.indexOf('const item = {'), log.indexOf('};', log.indexOf('const item = {')));
    expect(item).not.toMatch(/param|value|token|password/i);
    expect(item).toMatch(/id: reference/);
  });
});
