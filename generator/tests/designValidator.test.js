'use strict';

const fs = require('fs');
const path = require('path');
const { validateDesign, validateProjectDesigns } = require('../src');

const SAMPLES = path.resolve(__dirname, '../../samples/designs');
const load = (name) => JSON.parse(fs.readFileSync(path.join(SAMPLES, name), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));
const fields = (result) => result.errors.map((e) => e.field);

function specExample() {
  const md = fs.readFileSync(path.resolve(__dirname, '../../docs/DESIGN_JSON_SPEC.md'), 'utf8');
  return JSON.parse(md.match(/```json\n([\s\S]*?)```/)[1]);
}

describe('Design JSON validator (DESIGN_JSON_SPEC §7)', () => {
  test('sample designs and the spec example are valid', () => {
    ['work-orders.design.json', 'order-details.design.json'].forEach((f) => {
      expect(validateDesign(load(f))).toEqual({ valid: true, errors: [] });
    });
    expect(validateDesign(specExample()).valid).toBe(true);
  });

  test('rejects non-objects and unsupported schema versions', () => {
    expect(validateDesign(null).valid).toBe(false);
    expect(validateDesign([]).valid).toBe(false);
    const d = load('work-orders.design.json');
    d.schemaVersion = '2.0';
    expect(fields(validateDesign(d))).toEqual(['/schemaVersion']);
  });

  test('duplicate ids and bad id formats are reported with JSON pointers', () => {
    const d = load('work-orders.design.json');
    d.components[1].id = 'cmp_cols0001';
    d.components[2].id = 'button1';
    const r = validateDesign(d);
    expect(fields(r)).toEqual(expect.arrayContaining(['/components/1/id', '/components/2/id']));
    expect(r.errors.find((e) => e.field === '/components/1/id').message).toMatch(/Duplicate id/);
  });

  test('component names must be camelCase and unique', () => {
    const d = load('work-orders.design.json');
    d.components[1].name = 'Orders Grid';
    d.components[2].name = 'summaryRow';
    expect(fields(validateDesign(d))).toEqual(expect.arrayContaining(['/components/1/name', '/components/2/name']));
  });

  test('unknown component type, unknown prop and missing required prop', () => {
    const d = load('work-orders.design.json');
    d.components.push({ id: 'cmp_zzzz0001', type: 'Slider', name: 'slider', props: {} });
    const last = d.components.length - 1;
    d.components[1].props.colour = 'red';
    delete d.components[2].props.text;
    const f = fields(validateDesign(d));
    expect(f).toEqual(expect.arrayContaining([`/components/${last}/type`, '/components/1/props/colour', '/components/2/props/text']));
  });

  test('placement rules: only containers hold children, Columns slots match count, Tabs not inside Tabs', () => {
    const d = load('work-orders.design.json');
    d.components[1].children = [];
    d.components[0].slots.col3 = [];
    d.components.push({
      id: 'cmp_tabs0001',
      type: 'Tabs',
      name: 'outerTabs',
      props: { tabs: [{ id: 'tab_a', title: 'A' }] },
      slots: { tab_a: [{ id: 'cmp_tabs0002', type: 'Tabs', name: 'innerTabs', props: { tabs: [{ id: 'tab_b', title: 'B' }] } }] },
    });
    const r = validateDesign(d);
    const last = d.components.length - 1;
    expect(fields(r)).toEqual(expect.arrayContaining(['/components/1/children', '/components/0/slots/col3', `/components/${last}/slots/tab_a/0`]));
  });

  test('nesting depth above 6 is rejected', () => {
    const d = load('order-details.design.json');
    let node = { id: 'cmp_deep0000', type: 'Container', name: 'deep0', props: {} };
    const root = node;
    for (let i = 1; i <= 7; i += 1) {
      const child = { id: `cmp_deep000${i}`, type: 'Container', name: `deep${i}`, props: {} };
      node.children = [child];
      node = child;
    }
    d.components.push(root);
    expect(validateDesign(d).errors.some((e) => /deeper than 6/.test(e.message))).toBe(true);
  });

  test('unresolved references: event workflow, data-source target, variable, screen param, navigate params', () => {
    const d = load('work-orders.design.json');
    d.components[1].events.onRowSelect = 'wf_missing01';
    d.dataSources[0].outputs[0].target.component = 'cmp_nothere1';
    d.workflows[0].nodes[0].args.variable = 'var_unknown';
    d.workflows[0].nodes[1].args.params.orderId = { type: 'screenParam', name: 'notDeclared' };
    const f = fields(validateDesign(d));
    expect(f).toEqual(
      expect.arrayContaining([
        '/components/1/events/onRowSelect',
        '/dataSources/0/outputs/0/target/component',
        '/workflows/0/nodes/0/args/variable',
        '/workflows/0/nodes/1/args/params/orderId/name',
      ]),
    );
  });

  test('workflow graph: dangling next, unreachable node and cycles', () => {
    const d = load('work-orders.design.json');
    const w = d.workflows[0];
    w.nodes[1].next = 'act_set00001'; // cycle back to start
    w.nodes.push({ id: 'act_orphan01', action: 'ShowMessage', args: { message: 'x' } });
    w.nodes[0].onError = 'act_ghost001';
    const msgs = validateDesign(d)
      .errors.map((e) => e.message)
      .join(' | ');
    expect(msgs).toMatch(/cycle/);
    expect(msgs).toMatch(/not reachable/);
    expect(msgs).toMatch(/act_ghost001" does not exist/);
  });

  test('REST data sources: path must be relative and placeholders must have inputs', () => {
    const d = load('order-details.design.json');
    d.dataSources[0].inputs = [];
    const r1 = validateDesign(d);
    expect(r1.errors.some((e) => e.field === '/dataSources/0/path' && /\{orderId\}/.test(e.message))).toBe(true);
    const d2 = load('order-details.design.json');
    d2.dataSources[0].path = 'https://api.example.com/work-orders';
    expect(fields(validateDesign(d2))).toContain('/dataSources/0/path');
  });

  test('secrets anywhere in the document are rejected (FR-DJ-005)', () => {
    const d = load('work-orders.design.json');
    d.components[2].props.text = 'Server=sql01;Database=Prod;User Id=sa;Password=Secret1;';
    d.dataSources[0].path = '/work-orders';
    d.components[1].props.emptyText = 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghij';
    const r = validateDesign(d);
    expect(fields(r)).toEqual(expect.arrayContaining(['/components/2/props/text', '/components/1/props/emptyText']));
  });

  test('more than 150 components is rejected (FR-DJ-006)', () => {
    const d = load('order-details.design.json');
    for (let i = 0; i < 150; i += 1) {
      d.components.push({ id: `cmp_bulk${String(i).padStart(4, '0')}`, type: 'DisplayField', name: `bulk${i}`, props: {} });
    }
    expect(validateDesign(d).errors.some((e) => /at most 150/.test(e.message))).toBe(true);
  });

  test('every catalogue component type validates when correctly configured', () => {
    const d = load('order-details.design.json');
    d.components.push(
      { id: 'cmp_tbx00001', type: 'TextBox', name: 'notes', props: { label: 'Notes', inputType: 'multiline', maxLength: 200 } },
      { id: 'cmp_ddl00001', type: 'Dropdown', name: 'priority', props: { options: { source: 'static', items: [{ value: 'H', label: 'High' }] } } },
      { id: 'cmp_cdd00001', type: 'CascadingDropdown', name: 'subPriority', props: { options: { source: 'static', items: [] }, parentId: 'cmp_ddl00001' } },
      { id: 'cmp_dtp00001', type: 'DatePicker', name: 'visitDate', props: { mode: 'date' } },
      { id: 'cmp_upl00001', type: 'FileUpload', name: 'photos', props: { uploadTarget: { kind: 'rest', path: '/uploads' } } },
      { id: 'cmp_map00001', type: 'Map', name: 'siteMap', props: { showUserLocation: true } },
      { id: 'cmp_lst00001', type: 'ListBox', name: 'checklist', props: { items: { source: 'static', items: [] }, selection: 'multiple' } },
      { id: 'cmp_tab00001', type: 'Tabs', name: 'sections', props: { tabs: [{ id: 'tab_main', title: 'Main' }] }, slots: { tab_main: [] } },
    );
    expect(validateDesign(d)).toEqual({ valid: true, errors: [] });
  });

  test('the input object is not modified by validation', () => {
    const d = load('work-orders.design.json');
    const before = clone(d);
    validateDesign(d);
    expect(d).toEqual(before);
  });
});

describe('Project-level design rules', () => {
  const screens = () => [
    { screenId: 2, screenName: 'Work Orders', design: load('work-orders.design.json') },
    { screenId: 3, screenName: 'Order Details', design: load('order-details.design.json') },
    { screenId: 8, screenName: 'New Work Order', design: load('new-work-order.design.json') },
    { screenId: 9, screenName: 'Parts and Crew', design: load('parts-and-crew.design.json') },
  ];

  test('samples form a valid project', () => {
    expect(validateProjectDesigns(screens(), { requireInitial: true }).valid).toBe(true);
  });

  test('duplicate routeName, two initial screens, missing initial and unknown navigate target', () => {
    const s = screens();
    s[1].design.screen.routeName = 'work-orders';
    s[1].design.screen.isInitial = true;
    const msgs = validateProjectDesigns(s)
      .errors.map((e) => e.message)
      .join(' | ');
    expect(msgs).toMatch(/already used/);
    expect(msgs).toMatch(/Only one screen/);

    const s2 = screens();
    s2[0].design.screen.isInitial = false;
    expect(
      validateProjectDesigns(s2, { requireInitial: true })
        .errors.map((e) => e.message)
        .join(),
    ).toMatch(/exactly one/);

    const s3 = screens();
    s3[0].design.workflows[0].nodes[1].args.routeName = 'missing-screen';
    expect(validateProjectDesigns(s3).errors[0].message).toMatch(/not a screen in this project/);
  });
});
