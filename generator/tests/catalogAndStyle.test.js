'use strict';

const fs = require('fs');
const path = require('path');
const { validateDesign, generateProject, GenerationError, COMPONENT_TYPES } = require('../src');
const catalog = require('../src/catalog/componentCatalog.json');

const SAMPLES = path.resolve(__dirname, '../../samples');
const load = (f) => JSON.parse(fs.readFileSync(path.join(SAMPLES, 'designs', f), 'utf8'));
const { withMasters } = require('./withMasters');
const demo = () => withMasters(JSON.parse(fs.readFileSync(path.join(SAMPLES, 'demo-project.json'), 'utf8')));
const fields = (r) => r.errors.map((e) => e.field);
const fileOf = (r, p) => r.files.find((f) => f.path === p);

describe('Component catalog is the single source of truth', () => {
  test('every FRD V2.8 §B6 component is in the catalog with label, icon, group and style groups', () => {
    const expected = [
      'TextBox',
      'Dropdown',
      'CascadingDropdown',
      'DisplayField',
      'DataGrid',
      'Container',
      'Tabs',
      'Columns',
      'DatePicker',
      'FileUpload',
      'Map',
      'ListBox',
      'Button',
    ];
    // CR-002 (approved 2026-10-23): components added after FRD V2.8 §B6, introduced in schema 1.2
    const cr002 = ['Text', 'Checkbox', 'RadioGroup', 'Switch', 'SearchBox', 'Image', 'Icon', 'MetricCard', 'Chart', 'ProgressBar', 'Divider', 'Modal'];
    expect(Object.keys(catalog.components).sort()).toEqual([...expected, ...cr002].sort());
    cr002.forEach((t) => expect(catalog.components[t].since).toBe('1.2'));
    Object.values(catalog.components).forEach((def) => {
      expect(def.label && def.icon && def.group).toBeTruthy();
      def.styleGroups.forEach((g) => expect(catalog.styleGroups[g]).toBeDefined());
      def.props.forEach((p) => expect(p.key && p.label && p.editor).toBeTruthy());
    });
  });

  test('every style property referenced by a group is defined', () => {
    Object.values(catalog.styleGroups).forEach((g) => g.properties.forEach((p) => expect(catalog.styleProperties[p]).toBeDefined()));
  });

  test('validator view is derived from the catalog (input components get label/required/... automatically)', () => {
    expect(COMPONENT_TYPES.TextBox.props).toEqual(expect.arrayContaining(['label', 'required', 'placeholder', 'inputType']));
    expect(COMPONENT_TYPES.Dropdown.required).toEqual(['options']);
    expect(COMPONENT_TYPES.Button.styleKeys).toEqual(expect.arrayContaining(['backgroundColor', 'fontSize', 'borderRadius']));
    expect(COMPONENT_TYPES.Map.styleKeys).not.toContain('color');
  });

  test('catalog defaults produce a valid design for every component type', () => {
    const d = load('order-details.design.json');
    d.schemaVersion = '1.2';
    let n = 0;
    Object.entries(catalog.components).forEach(([type, def]) => {
      const props = {};
      [...(def.input ? catalog.inputProps : []), ...def.props].forEach((p) => {
        if (p.default !== undefined) props[p.key] = p.default;
      });
      Object.assign(props, def.defaults || {});
      n += 1;
      const node = { id: `cmp_dflt${String(n).padStart(4, '0')}`, type, name: `default${type}`, props };
      if (type === 'CascadingDropdown') props.parentId = 'cmp_dflt0002';
      if (def.container === 'children') node.children = [];
      if (type === 'Columns') node.slots = { col1: [], col2: [] };
      if (type === 'Tabs') node.slots = { tab_one: [], tab_two: [] };
      d.components.push(node);
    });
    // Dropdown must precede CascadingDropdown: insertion order follows the catalog (TextBox, Dropdown, CascadingDropdown, ...)
    expect(validateDesign(d)).toEqual({ valid: true, errors: [] });
  });
});

describe('Catalog-driven value validation', () => {
  test('select, number range, boolean and colour rules apply to props and common', () => {
    const d = load('inspection-form.design.json');
    const tabs = d.components[0];
    const inspector = tabs.slots.tab_details[0];
    inspector.props.inputType = 'date';
    inspector.props.maxLength = 99999;
    inspector.props.required = 'yes';
    inspector.common = { visible: 'no', responsive: 'watch' };
    d.components[2].props.variant = 'ghost';
    const f = fields(validateDesign(d));
    expect(f).toEqual(
      expect.arrayContaining([
        '/components/0/slots/tab_details/0/props/inputType',
        '/components/0/slots/tab_details/0/props/maxLength',
        '/components/0/slots/tab_details/0/props/required',
        '/components/0/slots/tab_details/0/common/visible',
        '/components/0/slots/tab_details/0/common/responsive',
        '/components/2/props/variant',
      ]),
    );
  });

  test('bound expressions are not type-checked as literals', () => {
    const d = load('inspection-form.design.json');
    expect(validateDesign(d).valid).toBe(true); // DisplayField.value is a component binding
  });

  test('options lists must be static item lists in Phase 2B', () => {
    const d = load('inspection-form.design.json');
    d.components[0].slots.tab_details[1].props.options = [{ value: 1 }];
    expect(fields(validateDesign(d))).toContain('/components/0/slots/tab_details/1/props/options');
  });

  test('Tabs defaultTab and Columns widths are cross-checked', () => {
    const d = load('inspection-form.design.json');
    d.components[0].props.defaultTab = 'tab_missing';
    d.components[0].slots.tab_details[3].props.widths = [1, 2, 3];
    expect(fields(validateDesign(d))).toEqual(expect.arrayContaining(['/components/0/props/defaultTab', '/components/0/slots/tab_details/3/props/widths']));
  });
});

describe('Design JSON 1.1 style', () => {
  test('valid styles pass', () => {
    expect(validateDesign(load('inspection-form.design.json')).valid).toBe(true);
  });

  test('style needs schemaVersion 1.1', () => {
    const d = load('inspection-form.design.json');
    d.schemaVersion = '1.0';
    expect(fields(validateDesign(d))).toEqual(expect.arrayContaining(['/components/1/style', '/components/2/style']));
  });

  test('unknown, non-applicable and out-of-range style values are rejected', () => {
    const d = load('inspection-form.design.json');
    d.components[2].style = { fontSize: 99, fontWeight: '900', backgroundColor: 'green', shadow: 3, width: 'huge' };
    d.components[1].style = { color: '#ff0000' }; // Container has no text style group
    const f = fields(validateDesign(d));
    expect(f).toEqual(
      expect.arrayContaining([
        '/components/2/style/fontSize',
        '/components/2/style/fontWeight',
        '/components/2/style/backgroundColor',
        '/components/2/style/shadow',
        '/components/2/style/width',
        '/components/1/style/color',
      ]),
    );
  });

  test('size accepts numbers and keywords', () => {
    const d = load('inspection-form.design.json');
    d.components[2].style = { width: '100%' };
    d.components[1].style = { width: 240, height: 120 };
    expect(validateDesign(d).valid).toBe(true);
  });
});

describe('Generator 0.2.0 reusable components', () => {
  const r = generateProject(demo());
  const screen = fileOf(r, 'screens/inspection-form.jsx').content;

  test('ships the full reusable component library and shared helpers', () => {
    ['Dropdown', 'ListBox', 'Tabs', 'FieldFrame', 'TextBox', 'Button'].forEach((c) => expect(fileOf(r, `components/${c}.jsx`)).toBeDefined());
    expect(fileOf(r, 'components/useVisibility.js')).toBeDefined();
    expect(fileOf(r, 'services/runtime.js').content).toContain('export function splitStyle');
  });

  test('cascading dropdown reuses Dropdown and is reset when the parent changes', () => {
    expect(screen).toContain("import Dropdown from '../components/Dropdown';");
    expect(screen).not.toMatch(/<CascadingDropdown\b|import CascadingDropdown/);
    expect(screen).toContain('parentValue={c.site.value}');
    expect(screen).toMatch(/set\("site", 'value', value\);[\s\S]*?set\("area", 'value', null\); \/\/ depends on site/);
  });

  test('design style is passed to components as a literal', () => {
    expect(screen).toContain('style={{"backgroundColor":"#2e9e5b","borderColor":"#2e9e5b","borderRadius":24,"fontSize":16}}');
  });

  test('tabs are controlled through the store and render slots by tab id', () => {
    expect(screen).toContain('activeTab={c.inspectionTabs.activeTab}');
    expect(screen).toContain('"tab_details": (');
    const logic = fileOf(r, 'screens/inspection-form.logic.js').content;
    expect(logic).toContain('cmp_tabs0001: {"activeTab":"tab_details"}, // inspectionTabs');
    expect(logic).toContain('cmp_chk00001: {"error":null,"value":[]}, // checks');
  });

  test('designable-but-not-generated types name the pending decision', () => {
    const input = demo();
    input.screens[2].design.components.push({ id: 'cmp_map00001', type: 'Map', name: 'siteMap', props: {} });
    try {
      generateProject(input);
      throw new Error('expected failure');
    } catch (err) {
      expect(err).toBeInstanceOf(GenerationError);
      expect(err.details[0].message).toMatch(/planned for Phase 5/);
    }
  });

  test('an editable grid needs at least one editable column', () => {
    const input = demo();
    input.screens[0].design.components[1].props.mode = 'editable';
    let err;
    try {
      generateProject(input);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(GenerationError);
    expect(err.details.map((d) => d.message).join('\n')).toMatch(/needs at least one editable column/);
  });
});

describe('CR-002 components and schema 1.2', () => {
  const base = () => {
    const d = load('order-details.design.json');
    d.schemaVersion = '1.2';
    return d;
  };
  const errorsOf = (d) => validateDesign(d).errors;

  test('new component types need schemaVersion 1.2 (additive)', () => {
    const d = base();
    d.schemaVersion = '1.1';
    d.components.push({ id: 'cmp_chk00001', type: 'Checkbox', name: 'agree', props: {} });
    expect(errorsOf(d)).toEqual([{ field: '/components/2/type', message: 'Checkbox requires schemaVersion 1.2.' }]);
    d.schemaVersion = '1.2';
    expect(errorsOf(d)).toEqual([]);
  });

  test('Time Picker is a Date Picker palette variant (mode time)', () => {
    expect(catalog.components.DatePicker.variants.map((v) => [v.label, v.props.mode])).toEqual([
      ['Date Picker', 'date'],
      ['Time Picker', 'time'],
    ]);
  });

  test('Modal sits at the top level only and is opened / closed by workflow actions', () => {
    const d = base();
    d.components.push({
      id: 'cmp_modal001',
      type: 'Modal',
      name: 'detailsModal',
      props: { title: 'Details' },
      children: [{ id: 'cmp_txt00001', type: 'Text', name: 'body', props: { text: 'Hi' } }],
    });
    d.components[0].children.push({ id: 'cmp_modal002', type: 'Modal', name: 'nested', props: {}, children: [] });
    d.workflows.push({
      id: 'wf_modal001',
      name: 'Show',
      start: 'act_open0001',
      nodes: [
        { id: 'act_open0001', action: 'OpenModal', args: { modal: 'cmp_modal001' }, next: 'act_clos0001' },
        { id: 'act_clos0001', action: 'CloseModal', args: { modal: 'cmp_txt00001' } },
      ],
    });
    const errs = errorsOf(d);
    expect(errs.map((e) => e.field)).toEqual(['/components/0/children/6', '/workflows/1/nodes/1/args/modal']);
    expect(errs[0].message).toMatch(/top level/);
    expect(errs[1].message).toMatch(/"body" is not a Modal/);
  });

  test('modal actions also need schema 1.2', () => {
    const d = base();
    d.schemaVersion = '1.1';
    d.workflows.push({
      id: 'wf_modal001',
      name: 'Show',
      start: 'act_open0001',
      nodes: [{ id: 'act_open0001', action: 'OpenModal', args: { modal: 'cmp_none0001' } }],
    });
    expect(errorsOf(d).map((e) => e.message)).toContain('OpenModal requires schemaVersion 1.2.');
  });

  test('icon names must be Bootstrap icons (bi- prefix optional); Button icons too', () => {
    const d = base();
    d.components.push({ id: 'cmp_icon0001', type: 'Icon', name: 'star', props: { name: 'bi-star-fill' } });
    d.components.push({ id: 'cmp_icon0002', type: 'Icon', name: 'bad', props: { name: 'not-an-icon' } });
    d.components.push({ id: 'cmp_btn00009', type: 'Button', name: 'saveBtn', props: { text: 'Save', icon: 'nope' } });
    expect(errorsOf(d).map((e) => e.field)).toEqual(['/components/3/props/name', '/components/4/props/icon']);
  });

  test('images need an http(s) URL; chart data must be rows; progress cannot exceed max', () => {
    const d = base();
    d.components.push({ id: 'cmp_img00001', type: 'Image', name: 'logo', props: { source: 'javascript:alert(1)' } });
    d.components.push({ id: 'cmp_chart001', type: 'Chart', name: 'sales', props: { data: [1, 2] } });
    d.components.push({ id: 'cmp_prog0001', type: 'ProgressBar', name: 'done', props: { value: 120, max: 100 } });
    d.components.push({ id: 'cmp_img00002', type: 'Image', name: 'ok', props: { source: 'https://example.com/a.png' } });
    expect(errorsOf(d).map((e) => e.field)).toEqual(['/components/2/props/source', '/components/3/props/data', '/components/4/props/value']);
  });
});
