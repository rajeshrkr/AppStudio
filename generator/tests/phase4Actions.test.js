'use strict';

const fs = require('fs');
const path = require('path');
const { generateProject, validateDesign, GenerationError, OPTIONAL_DEPENDENCIES } = require('../src');
const { loadTemplateModule } = require('../src/shared/templateModule');

const SAMPLES = path.resolve(__dirname, '../../samples');
const { withMasters } = require('./withMasters');
const demo = () => withMasters(JSON.parse(fs.readFileSync(path.join(SAMPLES, 'demo-project.json'), 'utf8')));
const load = (name) => JSON.parse(fs.readFileSync(path.join(SAMPLES, 'designs', name), 'utf8'));
const fileOf = (r, p) => r.files.find((f) => f.path === p);
const fields = (r) => r.errors.map((e) => e.field);
const messages = (r) => r.errors.map((e) => e.message).join('\n');

const { parseFormula, evaluateFormulaText, checkFormula, formulaReferences } = loadTemplateModule('expression.js');
const { fieldRules, validateFields, validateValue } = loadTemplateModule('validation.js');
const grid = loadTemplateModule('gridState.js');

describe('Formula language (services/expression.js, shared with apps and preview)', () => {
  const scope = {
    component: (name, prop) => ({ qty: { value: '5' }, status: { value: 'OPEN' }, lines: { rows: [{ a: 1 }, { a: '2' }] } })[name]?.[prop],
    variable: (name) => ({ total: 10 })[name],
    param: (name) => ({ orderId: 7 })[name],
    event: { row: { OrderID: 3 } },
    error: { message: 'Server said no' },
  };
  const ev = (f) => evaluateFormulaText(f, scope);

  test('operators, coercion and functions', () => {
    expect(ev("qty > 0 and status = 'OPEN'")).toBe(true);
    expect(ev('qty + 1')).toBe(6); // numeric text adds as a number
    expect(ev("'#' + qty")).toBe('#5');
    expect(ev('vars.total * 2 / 4')).toBe(5);
    expect(ev('params.orderId')).toBe(7);
    expect(ev('event.row.OrderID')).toBe(3);
    expect(ev('error.message')).toBe('Server said no');
    expect(ev("sum(lines.rows, 'a')")).toBe(3);
    expect(ev("isEmpty(notes) ? 'none' : upper(notes)")).toBe('none');
    expect(ev('1 / 0')).toBeNull();
    expect(ev('qty <> 5')).toBe(false);
    expect(ev("contains('Hello', 'ELL')")).toBe(true);
  });

  test('syntax errors carry a position; prototype keys never resolve', () => {
    expect(() => parseFormula('1 +')).toThrow(/ends too early/);
    expect(() => parseFormula('foo(1)')).toThrow(/Unknown function "foo"/);
    expect(() => parseFormula('today')).toThrow(/today is a function/);
    expect(() => parseFormula('vars')).toThrow(/vars\.<name>/);
    expect(ev('qty.__proto__')).toBeUndefined();
    expect(ev('vars.constructor')).toBeUndefined();
    expect(ev("event['__proto__']")).toBeUndefined();
  });

  test('references are listed and checked against the screen', () => {
    expect(formulaReferences(parseFormula('a + vars.x + params.p + event.y + g.rows[vars.i]'))).toEqual([
      { kind: 'component', name: 'a', property: 'value' },
      { kind: 'variable', name: 'x' },
      { kind: 'param', name: 'p' },
      { kind: 'event' },
      { kind: 'component', name: 'g', property: 'rows' },
      { kind: 'variable', name: 'i' },
    ]);
    expect(checkFormula('qty2 > vars.zz', { components: new Set(['qty']), variables: new Set(), params: new Set() })).toEqual([
      'Unknown name "qty2" (no component with that name).',
      'Unknown variable "vars.zz".',
    ]);
  });
});

describe('Validate step and editable grid (services/validation.js, gridState.js)', () => {
  test('field rules come from the design, with container ancestry', () => {
    const rules = fieldRules(load('new-work-order.design.json'));
    expect(rules.map((r) => r.name)).toEqual(['orderTitle', 'customer', 'site', 'priority', 'dueDate', 'details', 'attachments']);
    expect(rules.find((r) => r.name === 'site').ancestors).toEqual(['cmp_nwcols01']);
  });

  test('values are checked per type; hidden fields and other containers are skipped', () => {
    const rules = fieldRules(load('new-work-order.design.json'));
    const values = { cmp_nwtitl01: 'abc', cmp_nwcust01: null, cmp_nwsite01: 21, cmp_nwprio01: 'High', cmp_nwdue001: '2000-01-01', cmp_nwfile01: [] };
    const read = (id, prop) => (prop === 'value' ? values[id] : undefined);
    const all = validateFields(rules, null, read);
    expect(all.valid).toBe(false);
    expect(all.fieldErrors.cmp_nwtitl01).toBe('Title needs at least 5 characters.');
    expect(all.fieldErrors.cmp_nwcust01).toBe('Customer is required.');
    expect(all.fieldErrors.cmp_nwdue001).toMatch(/^Due date cannot be before \d{4}-\d{2}-\d{2}\.$/);
    const inRow = validateFields(rules, 'cmp_nwcols01', read);
    expect(Object.keys(inRow.fieldErrors)).toEqual(['cmp_nwcust01', 'cmp_nwsite01']);
    const hidden = validateFields(rules, null, (id, prop) => (prop === 'visible' && id === 'cmp_nwcust01' ? false : read(id, prop)));
    expect(hidden.fieldErrors.cmp_nwcust01).toBeNull();
    expect(validateValue({ type: 'TextBox', label: 'Phone', rules: { pattern: '\\d{10}' } }, '12')).toBe('Phone is not in the expected format.');
    expect(validateValue({ type: 'Checkbox', label: 'Terms', rules: { required: true } }, false)).toBe('Terms must be ticked.');
  });

  test('change tracking sends only changed rows and commits them after a save', () => {
    const rows = [
      { id: 1, q: 5 },
      { id: 2, q: 6 },
      { id: 3, q: 7 },
    ];
    let s = grid.emptyGridEdits();
    s = grid.editCell(rows, s, 'id', '1', 'q', 9);
    s = grid.editCell(rows, s, 'id', '2', 'q', 6); // same as loaded: not a change
    s = grid.addRow(rows, s, 'id', { q: 1 });
    s = grid.toggleDeleteRow(rows, s, 'id', '3');
    expect(s.changes).toEqual({ added: [{ q: 1 }], modified: [{ id: 1, q: 9 }], deleted: [{ id: 3, q: 7 }] });
    expect(grid.changeCount(s)).toBe(3);
    const rules = [
      { id: 'g', type: 'DataGrid', ancestors: [], visible: true, columns: [{ field: 'q', header: 'Qty', type: 'number', required: true, min: 2 }] },
    ];
    const res = validateFields(rules, 'g', (id, prop) => s[prop]);
    expect(res.cellErrors.g).toEqual({ 'new-1': { q: 'Qty must be at least 2.' } });
    const committed = grid.commitRows(rows, s, 'id');
    expect(committed.rows).toEqual([{ id: 1, q: 9 }, { id: 2, q: 6 }, { q: 1 }]);
    expect(grid.changeCount(committed)).toBe(0);
    const one = grid.commitRows(rows, s, 'id', ['1']);
    expect(one.changes.modified).toEqual([]);
    expect(one.changes.added).toHaveLength(1);
  });
});

describe('Validator: action steps (FR-WF-002, FR-WF-004)', () => {
  test('J3 and J4 samples are valid', () => {
    expect(validateDesign(load('new-work-order.design.json'))).toEqual({ valid: true, errors: [] });
    expect(validateDesign(load('parts-and-crew.design.json'))).toEqual({ valid: true, errors: [] });
  });

  test('formula, condition, script, confirm, message and edge rules', () => {
    const d = load('new-work-order.design.json');
    const wf = d.workflows.find((w) => w.id === 'wf_submit01');
    const node = (id) => wf.nodes.find((n) => n.id === id);
    node('act_cond0001').args.expr = "priorty = 'High'";
    node('act_tidy0001').args.code = 'await app.get(';
    node('act_cnfrm001').args.message = '';
    node('act_fixmsg01').args.kind = 'banner';
    node('act_valid001').nextTrue = 'act_save0001';
    node('act_cnfhi001').args.message = { type: 'formula', expr: 'vars.missing' };
    node('act_valid001').args.container = 'cmp_nope0001';
    const r = validateDesign(d);
    const m = messages(r);
    expect(m).toMatch(/Unknown name "priorty"/);
    expect(m).toMatch(/JavaScript syntax error/);
    expect(m).toMatch(/message is required/);
    expect(m).toMatch(/kind must be "toast" or "alert"/);
    expect(m).toMatch(/Validate continues with next \(and onError\)/);
    expect(m).toMatch(/Unknown variable "vars.missing"/);
    expect(m).toMatch(/Component "cmp_nope0001" does not exist/);
  });

  test('a Condition continues only with nextTrue / nextFalse; script values are refused', () => {
    const d = load('new-work-order.design.json');
    const wf = d.workflows.find((w) => w.id === 'wf_submit01');
    wf.nodes.find((n) => n.id === 'act_cond0001').next = 'act_save0001';
    d.dataSources[2].inputs[0].from = { type: 'script', handler: 'x' };
    const r = validateDesign(d);
    expect(messages(r)).toMatch(/A Condition continues with nextTrue \/ nextFalse/);
    expect(fields(r)).toContain('/dataSources/2/inputs/0/from');
  });

  test('editable grid columns, date bounds and upload targets are checked', () => {
    const d = load('parts-and-crew.design.json');
    d.components[2].props.columns[2].min = 'zero';
    d.components[2].props.columns[0].pattern = '([a-';
    const j3 = load('new-work-order.design.json');
    j3.components.find((c) => c.id === 'cmp_nwdue001').props.max = '31/12/2026';
    j3.components.find((c) => c.id === 'cmp_nwfile01').props.uploadTarget = { kind: 'ftp' };
    expect(messages(validateDesign(d))).toMatch(
      /min must be a number[\s\S]*pattern is not a valid regular expression|pattern is not a valid regular expression[\s\S]*min must be a number/,
    );
    const m = messages(validateDesign(j3));
    expect(m).toMatch(/max must be "today" or a date/);
    expect(m).toMatch(/kind must be "rest" or "gateway"/);
  });
});

describe('Generator 0.5.0: actions, Date Picker, File Upload, editable grid', () => {
  const r = generateProject(demo());

  test('actions compile the branching into numbered steps through services/actions.js', () => {
    const logic = fileOf(r, 'screens/new-work-order.logic.js').content;
    expect(logic).toContain('async function scriptTidy0001(app) {');
    expect(logic).toContain("await app.set('orderTitle'");
    expect(logic).toContain('if ((await step(1, "CustomScript", {}, scriptTidy0001)) === FAILED) return false;');
    // A condition: its answer is YES or NO; each branch is a plain if / else.
    expect(logic).toMatch(/const answer4 = await step\(4, "Condition", \{"expr":"priority = 'High' and dueDate = today\(\)"\}\);\n {2}if \(answer4 === FAILED\) return false;\n {2}if \(answer4 === YES\) \{/);
    expect(logic).toMatch(/export async function onCreateWorkOrder\(ctx\) \{\n {2}const step = startAction\(ctx, SCREEN, "[^"]+"\);\n {2}let ok = true;[\s\S]*return ok;\n\}/);
  });

  test('the UI gets everything from its logic file: names, rules, data calls', () => {
    const screen = fileOf(r, 'screens/new-work-order.jsx').content;
    const logic = fileOf(r, 'screens/new-work-order.logic.js').content;
    expect(screen).toContain("import { useScreen } from '../services/useScreen';");
    expect(screen).toContain("import * as logic from './new-work-order.logic';");
    expect(screen).toMatch(/const \{ c, set, ctx, parameterErrors \} = useScreen\(logic\);/);
    expect(logic).toContain('  orderTitle: "cmp_nwtitl01", // Text Box');
    expect(logic).toContain('export const FIELD_RULES = [');
    expect(logic).toMatch(/DATA_SOURCE_IDS = \{[^}]*bnd_create01: "[a-z]\w*"/);
    expect(logic).toContain('store.getState().set("dueDate", \'value\', initialDateValue({"defaultValue":"today","mode":"date"})); // today');
    expect(screen).toMatch(/<FileUpload[\s\S]*onChange=\{\(value\) => \{\s*set\("attachments", 'value', value\);/);
  });

  test('editable grids keep change tracking in the store and commit on a successful save', () => {
    const screen = fileOf(r, 'screens/parts-and-crew.jsx').content;
    expect(screen).toContain('onEdit={(patch) => setProps("partsGrid", patch)}');
    expect(screen).toContain('onSave={(event) => logic.onSaveParts({ ...ctx, event: event || {} })}');
    const logic = fileOf(r, 'screens/parts-and-crew.logic.js').content;
    expect(logic).toMatch(/cmp_partgrd1: \{"added":\[\],"cellErrors":\{\},"changeKeys"/);
    expect(logic).toContain("import { createScreenStore } from '../services/screenStore';");
    expect(logic).toContain('resetGrids: ["partsGrid"]');
    expect(logic).toContain('"added": getPath(ctx.event, "changes.added")');
    expect(logic).toContain("import { loadData } from '../services/dataLoader';");
  });

  test('native libraries are added only when used; the message layer is in the layout', () => {
    const pkg = JSON.parse(fileOf(r, 'package.json').content);
    expect(pkg.dependencies).toMatchObject({ ...OPTIONAL_DEPENDENCIES.DatePicker, ...OPTIONAL_DEPENDENCIES.FileUpload });
    expect(JSON.parse(fileOf(r, 'app.json').content).expo.plugins).toContainEqual(['expo-image-picker', expect.any(Object)]);
    expect(fileOf(r, 'app/_layout.jsx').content).toContain('<MessageHost />');
    ['components/DatePicker.web.jsx', 'components/FileUpload.jsx', 'components/EditableGrid.jsx', 'services/actions.js', 'services/expression.js'].forEach(
      (p) => expect(fileOf(r, p)).toBeTruthy(),
    );

    const input = demo();
    input.screens = input.screens.filter((s) => s.screenId === 2 || s.screenId === 3);
    const wo = input.screens[0].design;
    wo.components = wo.components.filter((c) => c.id !== 'cmp_wonav001');
    wo.workflows = wo.workflows.filter((w) => !['wf_new00001', 'wf_parts001'].includes(w.id));
    const small = generateProject(input);
    const deps = JSON.parse(fileOf(small, 'package.json').content).dependencies;
    expect(deps['@react-native-community/datetimepicker']).toBeUndefined();
    expect(deps['expo-document-picker']).toBeUndefined();
    expect(fileOf(small, 'components/DatePicker.jsx')).toBeUndefined();
    expect(fileOf(small, 'components/FileUpload.web.jsx')).toBeUndefined();
  });

  test('Map is still reported as Phase 5', () => {
    const input = demo();
    input.screens[0].design.components.push({ id: 'cmp_map00001', type: 'Map', name: 'siteMap', props: {} });
    expect(() => generateProject(input)).toThrow(GenerationError);
  });

  test('output is deterministic', () => {
    expect(generateProject(demo()).checksum).toBe(r.checksum);
  });
});
