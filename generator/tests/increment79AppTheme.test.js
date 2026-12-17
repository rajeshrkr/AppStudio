'use strict';

/** Increment 79: App Theme - the PM's look for the whole generated app. */
const { appThemeErrors, normalizeAppTheme, buildTheme } = require('../src');
const { generateProject } = require('../src/generator/projectGenerator');
const catalog = require('../src/catalog/componentCatalog.json');

const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
const design = {
  schemaVersion: '1.2',
  screen: { title: 'Home', routeName: 'home', isInitial: true, parameters: [] },
  components: [{ id: 'cmp_btn00001', type: 'Button', name: 'okButton', props: { text: 'OK' }, masterComponentId: masters.Button }],
  dataSources: [],
  workflows: [],
  variables: [],
};
const generate = (project) => {
  const r = generateProject({
    project: { projectId: 5, projectName: 'Theme', currentVersion: '1.0.0', expoSlug: 'theme', androidPackage: 'com.mobilecode.theme', apiBaseUrlDev: 'https://api.example.com', ...project },
    screens: [{ screenId: 1, screenName: 'Home', status: 'Active', designVersionNo: 1, design }],
    approvedComponents: approved,
  });
  const file = (p) => r.files.find((f) => f.path === p).content;
  return { r, file };
};
const tokensOf = (themeJs) => JSON.parse(/export const theme = (\{[\s\S]*?\n\});/.exec(themeJs)[1]);

describe('Theme rules', () => {
  test('presets, defaults and unknown values', () => {
    const t = normalizeAppTheme({ preset: 'crimson', radius: 40, fontSize: 'huge', buttonShape: 'pill' });
    expect(t).toMatchObject({ preset: 'crimson', radius: 24, fontSize: 'normal', buttonShape: 'pill', inputStyle: 'outlined' });
    expect(t.colors.primary).toBe('#d63c4b');
    // No theme saved: the legacy "Theme primary colour" is the primary colour.
    expect(normalizeAppTheme(null, '#4F9F32').colors.primary).toBe('#4f9f32');
  });

  test('bad values and unreadable text are refused', () => {
    const fields = appThemeErrors({ colors: { primary: 'blue', glow: '#ffffff', text: '#fefefe' }, density: 'tight', radius: 99 }).map((e) => e.field);
    expect(fields).toEqual(
      expect.arrayContaining(['/appTheme/colors/primary', '/appTheme/colors/glow', '/appTheme/density', '/appTheme/radius', '/appTheme/colors/text']),
    );
    expect(appThemeErrors({ preset: 'midnight', colors: { primary: '#4c8dff' } })).toEqual([]);
  });

  test('tokens: readable text on primary, button / input / header styles, density and font scale', () => {
    const k = buildTheme({ preset: 'custom', colors: { primary: '#ffd54f' }, buttonShape: 'pill', inputStyle: 'underline', headerStyle: 'surface', centerTitle: true, density: 'compact', fontSize: 'large' });
    expect(k.colors.onPrimary).toBe('#1b2a41'); // dark text on a yellow primary
    expect(k.button).toEqual({ radius: 999, style: 'filled' });
    expect(k.input).toEqual({ style: 'underline', radius: 0 });
    expect(k.header).toMatchObject({ background: '#ffffff', centerTitle: true, statusBar: 'dark' });
    expect(k.spacing).toEqual({ xs: 3, sm: 6, md: 10, lg: 16 });
    expect(k.fontScale).toBe(1.1);
    expect(buildTheme({ preset: 'midnight' }).dark).toBe(true);
  });
});

describe('Generated app', () => {
  test('theme.js carries the App Theme; the title bar follows it', () => {
    const { file } = generate({ deviceSettings: { permissions: {}, appTheme: { preset: 'emerald', buttonShape: 'pill', headerStyle: 'surface', centerTitle: true, fontSize: 'large' } } });
    const tokens = tokensOf(file('theme/theme.js'));
    expect(tokens.colors.primary).toBe('#0f8a5f');
    expect(tokens.button.radius).toBe(999);
    expect(tokens.fontScale).toBe(1.1);
    expect(file('theme/theme.js')).toMatch(/export const fs = \(size\) => Math\.round\(size \* theme\.fontScale\);/);
    const layout = file('app/_layout.jsx');
    expect(layout).toMatch(/headerStyle: \{ backgroundColor: theme\.header\.background \}/);
    expect(layout).toMatch(/headerTitleAlign: theme\.header\.centerTitle \? 'center' : 'left'/);
    expect(layout).toMatch(/<StatusBar style=\{theme\.header\.statusBar\} \/>/);
  });

  test('without an App Theme the legacy primary colour is used (existing projects keep their look)', () => {
    const { file } = generate({ themePrimaryColor: '#4f9f32' });
    const tokens = tokensOf(file('theme/theme.js'));
    expect(tokens.colors.primary).toBe('#4f9f32');
    expect(tokens.colors.background).toBe('#f3f6fb');
    expect(tokens.radius).toBe(8);
  });

  test('components size their text with the theme font scale', () => {
    const { file } = generate({});
    expect(file('components/Button.jsx')).toMatch(/fontSize: fs\(15\)/);
    expect(file('components/FieldFrame.jsx')).toMatch(/import \{ theme, fs \} from '..\/theme\/theme';/);
  });
});
