'use strict';

/**
 * Increment 77: screen appearance for designs like a login screen - hidden title bar, background (colour,
 * gradient, decoration shapes, image), placeholder colour, Icon alignment, corner radius up to 999 (circles).
 */
const { validateDesign } = require('../src');
const { generateProject } = require('../src/generator/projectGenerator');
const catalog = require('../src/catalog/componentCatalog.json');

const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
const BLUE = '#42a5f5';
const PURPLE = '#7479ff';

function loginDesign(screenExtra = {}) {
  const field = { width: '75%', alignSelf: 'center', backgroundColor: PURPLE, borderRadius: 999, color: '#ffffff', placeholderColor: '#ffffff', textAlign: 'center' };
  const components = [
    { id: 'cmp_avatar01', type: 'Icon', name: 'avatarIcon', props: { name: 'person-circle', size: 96 }, style: { color: BLUE, alignSelf: 'center' } },
    { id: 'cmp_user0001', type: 'TextBox', name: 'userNameBox', props: { label: '', placeholder: 'Username' }, style: field },
    { id: 'cmp_pass0001', type: 'TextBox', name: 'passwordBox', props: { label: '', placeholder: 'Password', inputType: 'password' }, style: field },
    { id: 'cmp_signin01', type: 'Button', name: 'signInButton', props: { text: 'Sign in' }, style: { borderRadius: 999, backgroundColor: BLUE } },
  ].map((c) => ({ ...c, masterComponentId: masters[c.type] }));
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Sign in',
      routeName: 'login',
      isInitial: true,
      parameters: [],
      hideHeader: true,
      background: { color: '#ffffff', gradientTo: '#e3f2fd', gradientDirection: 'vertical', decoration: 'circlesTop', decorationColor: '#64b5f6', decorationColor2: PURPLE },
      ...screenExtra,
    },
    components,
    dataSources: [],
    workflows: [],
    variables: [],
  };
}

const generate = (design) =>
  generateProject({
    project: { projectId: 3, projectName: 'Login', currentVersion: '1.0.0', expoSlug: 'login', androidPackage: 'com.mobilecode.login', apiBaseUrlDev: 'https://api.example.com' },
    screens: [{ screenId: 1, screenName: 'Login', status: 'Active', designVersionNo: 1, design }],
    approvedComponents: approved,
  });

describe('Validator', () => {
  test('the login design with the new settings is valid', () => {
    expect(validateDesign(loginDesign()).errors).toEqual([]);
  });

  test('bad appearance settings are reported', () => {
    const d = loginDesign({ hideHeader: 'yes', background: { gradientTo: '#fff', decoration: 'stars', image: 'http://x.example.com/a.png', imageOpacity: 3, extra: 1 } });
    d.components[0].style.borderRadius = 1000;
    expect(validateDesign(d).errors.map((e) => `${e.field} ${e.message}`)).toEqual(
      expect.arrayContaining([
        '/screen/hideHeader hideHeader must be true or false.',
        '/screen/background/gradientTo Use a #RRGGBB colour.',
        '/screen/background/color A gradient needs a background colour to start from.',
        expect.stringMatching(/^\/screen\/background\/decoration Decoration must be one of/),
        '/screen/background/image Background image must be an https:// URL.',
        '/screen/background/imageOpacity Image opacity must be between 0.1 and 1.',
        '/screen/background/extra Unknown background setting "extra".',
        expect.stringMatching(/^\/components\/0\/style\/borderRadius /),
      ]),
    );
  });

  test('placeholder colour only applies to inputs', () => {
    const d = loginDesign();
    d.components[3].style.placeholderColor = '#ffffff';
    expect(validateDesign(d).errors.map((e) => e.message)).toEqual(['Style "placeholderColor" does not apply to Button.']);
  });
});

describe('Generated screen', () => {
  const r = generate(loginDesign());
  const screen = r.files.find((f) => /^screens\/login\.jsx$/.test(f.path)).content;

  test('hidden title bar: header off, dark status bar, content below the status bar', () => {
    expect(screen).toMatch(/<Stack\.Screen options=\{\{ title: "Sign in", headerShown: false \}\} \/>/);
    expect(screen).toMatch(/import \{ useSafeAreaInsets \} from 'react-native-safe-area-context';/);
    expect(screen).toMatch(/paddingTop: insets\.top \+ theme\.spacing\.md/);
    expect(screen).toMatch(/<StatusBar style="dark" \/>/);
  });

  test('background layer is drawn behind the content (react-native-svg, no new library)', () => {
    expect(screen).toMatch(/import ScreenBackground from '..\/components\/ScreenBackground';/);
    expect(screen).toMatch(/<ScreenBackground background=\{[^}]*"decoration":\s*"circlesTop"/);
    expect(r.files.some((f) => f.path === 'components/ScreenBackground.jsx')).toBe(true);
    expect(r.files.some((f) => f.path === 'services/screenBackground.js')).toBe(true);
    expect(Object.keys(JSON.parse(r.files.find((f) => f.path === 'package.json').content).dependencies)).not.toContain('expo-linear-gradient');
  });

  test('placeholder colour and Icon alignment reach the components', () => {
    expect(screen).toMatch(/"placeholderColor":\s*"#ffffff"/);
    expect(screen).toMatch(/<Icon[\s\S]*?"alignSelf":\s*"center"/);
  });

  test('screens without appearance settings: no background or hidden header; content clear of the navigation bar', () => {
    const plain = loginDesign();
    delete plain.screen.hideHeader;
    delete plain.screen.background;
    const out = generate(plain).files.find((f) => /^screens\/login\.jsx$/.test(f.path)).content;
    expect(out).not.toMatch(/ScreenBackground|headerShown|insets\.top/);
    expect(out).toMatch(/contentContainerStyle=\{\[styles\.content, \{ paddingBottom: insets\.bottom \+ theme\.spacing\.lg \* 2 \}\]\}/);
  });
});
