'use strict';

/**
 * Android draws edge to edge (Expo SDK 54+): the app paints behind the status bar and the phone's navigation bar.
 * Generated apps keep the window in the theme background (no black strip), keep content, fixed bottom bars, toasts
 * and dropdown sheets above the navigation bar, and move above the keyboard.
 */
const fs = require('node:fs');
const path = require('node:path');
const { generateProject } = require('../src/generator/projectGenerator');
const catalog = require('../src/catalog/componentCatalog.json');

const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
let n = 0;
const id = () => `cmp_${String((n += 1)).padStart(8, '0')}`;
const text = (name, t) => ({ id: id(), type: 'Text', name, props: { text: t }, masterComponentId: masters.Text });
const box = (name, dock, children = []) => ({ id: id(), type: 'Container', name, props: { direction: 'horizontal', border: false, dock }, children, masterComponentId: masters.Container });
const design = (components) => ({ schemaVersion: '1.2', screen: { title: 'Home', routeName: 'home', isInitial: true, parameters: [] }, components, dataSources: [], workflows: [], variables: [] });
const generate = (components) =>
  generateProject({
    project: { projectId: 4, projectName: 'Edge', currentVersion: '1.0.0', expoSlug: 'edge', androidPackage: 'com.mobilecode.edge', apiBaseUrlDev: 'https://api.example.com' },
    screens: [{ screenId: 1, screenName: 'Home', status: 'Active', designVersionNo: 1, design: design(components) }],
    approvedComponents: approved,
  });
const file = (r, p) => (r.files.find((f) => f.path === p) || {}).content;

describe('edge to edge', () => {
  const r = generate([text('title', 'Hello'), box('bottomMenu', 'bottom', [text('a', 'Home'), text('b', 'Orders')])]);

  test('the window and the app root use the theme background; expo-system-ui is a dependency', () => {
    const appJson = JSON.parse(file(r, 'app.json'));
    const theme = file(r, 'theme/theme.js');
    expect(appJson.expo.backgroundColor).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(theme).toContain(appJson.expo.backgroundColor);
    expect(JSON.parse(file(r, 'package.json')).dependencies['expo-system-ui']).toMatch(/^~58\./);
    const layout = file(r, 'app/_layout.jsx');
    expect(layout).toMatch(/SystemUI\.setBackgroundColorAsync\(theme\.colors\.background\)/);
    expect(layout).toMatch(/<KeyboardAvoidingView behavior="padding" style=\{\{ flex: 1, backgroundColor: theme\.colors\.background \}\}>/);
    expect(layout).toMatch(/<\/KeyboardAvoidingView>\n {2}\);/);
  });

  test('a bottom menu (Container docked Bottom) stays above the navigation bar', () => {
    const s = file(r, 'screens/home.jsx');
    expect(s).toMatch(/<View style=\{\[styles\.dockBottom, \{ paddingBottom: insets\.bottom \+ theme\.spacing\.sm \}\]\}>/);
    expect(s).toMatch(/const insets = useSafeAreaInsets\(\);/);
    // The scrolling content ends above the bottom menu, which already takes the inset.
    expect(s).toMatch(/contentContainerStyle=\{styles\.content\}/);
  });

  test('toasts and dialogs keep clear of the bars; dropdown sheets too; pop-ups move above the keyboard', () => {
    expect(file(r, 'components/MessageHost.jsx')).toMatch(/bottom: TOAST_OFFSET \+ insets\.bottom/);
    expect(file(r, 'components/useInsets.js')).toMatch(/useSafeAreaInsets/);
    expect(file(r, 'components/useInsets.web.js')).toBeUndefined(); // Studio preview only
    const overlay = fs.readFileSync(path.join(__dirname, '../app-template/components/Overlay.jsx'), 'utf8');
    expect(overlay).toMatch(/<KeyboardAvoidingView behavior="padding"/);
    const dropdown = fs.readFileSync(path.join(__dirname, '../app-template/components/Dropdown.jsx'), 'utf8');
    expect(dropdown).toMatch(/paddingBottom: theme\.spacing\.md \+ insets\.bottom/);
  });
});
