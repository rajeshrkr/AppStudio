'use strict';

/** Increment 78: Container Dock (none / top / bottom / left / right / fill) and content alignment. */
const { validateDesign } = require('../src');
const { generateProject } = require('../src/generator/projectGenerator');
const catalog = require('../src/catalog/componentCatalog.json');

const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
let n = 0;
const id = () => `cmp_${String((n += 1)).padStart(8, '0')}`;
const text = (name, t) => ({ id: id(), type: 'Text', name, props: { text: t }, masterComponentId: masters.Text });
const box = (name, dock, children = [], props = {}) => ({ id: id(), type: 'Container', name, props: { direction: 'vertical', border: false, dock, ...props }, children, masterComponentId: masters.Container });

function design(components, screen = {}) {
  return { schemaVersion: '1.2', screen: { title: 'Dock', routeName: 'dock', isInitial: true, parameters: [], ...screen }, components, dataSources: [], workflows: [], variables: [] };
}
const generate = (d) =>
  generateProject({
    project: { projectId: 4, projectName: 'Dock', currentVersion: '1.0.0', expoSlug: 'dock', androidPackage: 'com.mobilecode.dock', apiBaseUrlDev: 'https://api.example.com' },
    screens: [{ screenId: 1, screenName: 'Dock', status: 'Active', designVersionNo: 1, design: d }],
    approvedComponents: approved,
  });
const screenOf = (r) => r.files.find((f) => f.path === 'screens/dock.jsx').content;

describe('Validator', () => {
  test('all dock values are valid on the screen and inside a Container', () => {
    const d = design([
      box('header', 'top', [text('title', 'Orders')]),
      box('menu', 'left', [text('m', 'Menu')]),
      box('body', 'fill', [box('inner', 'right', [text('r', 'R')]), box('innerFill', 'fill')]),
      box('footer', 'bottom', [text('f', 'Footer')]),
    ]);
    expect(validateDesign(d).errors).toEqual([]);
  });

  test('one Fill per level; no Dock inside Modal / Tabs / Columns', () => {
    const d = design([box('a', 'fill'), box('b', 'fill')]);
    expect(validateDesign(d).errors.map((e) => e.message)).toContain('Only one Container can be docked as Fill here; set the others to another dock or None.');
    const modal = { id: id(), type: 'Modal', name: 'popup', props: { title: 'P' }, children: [box('inModal', 'top')], masterComponentId: masters.Modal };
    expect(validateDesign(design([modal])).errors.map((e) => e.message)).toContain('Dock works on the screen or inside a Container, not inside Modal. Set Dock to None.');
    const bad = design([box('x', 'middle')]);
    expect(validateDesign(bad).errors.length).toBeGreaterThan(0);
  });
});

describe('Generated screen', () => {
  test('Top and Bottom stay fixed outside the scrolling area; Left / Right / Fill use the dock layout', () => {
    const r = generate(
      design([box('header', 'top', [text('title', 'Orders')]), box('menu', 'left'), box('body', 'fill', [text('b', 'Body')]), box('footer', 'bottom')]),
    );
    const s = screenOf(r);
    expect(s).toMatch(/import DockLayout, \{ DockSlot \} from '..\/components\/DockLayout';/);
    // header before the ScrollView, footer after it
    expect(s.indexOf('testID="header"')).toBeLessThan(s.indexOf('<ScrollView'));
    expect(s.indexOf('testID="footer"')).toBeGreaterThan(s.indexOf('</ScrollView>'));
    expect(s).toMatch(/contentContainerStyle=\{\[styles\.content, styles\.contentFill\]\}/);
    expect(s).toMatch(/<DockLayout>\s*<DockSlot dock="left">[\s\S]*<DockSlot dock="fill">[\s\S]*<\/DockLayout>/);
    expect(s).toMatch(/dock="fill"/);
    expect(r.files.some((f) => f.path === 'components/DockLayout.jsx')).toBe(true);
  });

  test('splash: a Fill container with centred content fills the screen', () => {
    const logo = { id: id(), type: 'Image', name: 'logo', props: { source: 'https://example.com/logo.png', aspectRatio: '1:1' }, masterComponentId: masters.Image };
    const r = generate(design([box('splash', 'fill', [logo], { justifyContent: 'center', alignItems: 'center' })], { hideHeader: true }));
    const s = screenOf(r);
    expect(s).toMatch(/justifyContent="center"/);
    expect(s).toMatch(/alignItems="center"/);
    expect(s).toMatch(/import DockLayout, \{ DockSlot \}/);
    expect(s).toMatch(/\[styles\.content, styles\.contentFill, \{ paddingTop: insets\.top \+ theme\.spacing\.md, paddingBottom: insets\.bottom \+ theme\.spacing\.lg \* 2 \}\]/);
  });

  test('docking inside a Container only (no screen-level dock): DockSlot without DockLayout import', () => {
    const s = screenOf(generate(design([box('card', 'none', [box('side', 'left'), text('t', 'x')])])));
    expect(s).toMatch(/import \{ DockSlot \} from '..\/components\/DockLayout';/);
    expect(s).not.toMatch(/<DockLayout>/);
    expect(s).toMatch(/contentContainerStyle=\{\[styles\.content, \{ paddingBottom: insets\.bottom \+ theme\.spacing\.lg \* 2 \}\]\}/);
  });

  test('screens without Dock are unchanged', () => {
    const s = screenOf(generate(design([box('card', 'none', [text('t', 'x')])])));
    expect(s).not.toMatch(/DockLayout|DockSlot|contentFill/);
  });
});
