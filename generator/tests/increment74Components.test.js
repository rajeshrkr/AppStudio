'use strict';

/**
 * Increment 74 components: List / Card List, Signature Pad, Number / Currency, Multi-select Chips,
 * Collapsible Section, Step Wizard, Status Badge and Location Capture. Catalog, validator, generated code,
 * native dependency / permission handling and the shared validation rules (app = Studio preview).
 */
const { parse } = require('@babel/parser');
const { validateDesign } = require('../src');
const { generateProject } = require('../src/generator/projectGenerator');
const { loadTemplateModule } = require('../src/shared/templateModule');
const catalog = require('../src/catalog/componentCatalog.json');

const { fieldRules, validateFields, validateValue, resetTargets } = loadTemplateModule('validation.js');
const { baseState, VALUE_INPUTS, EVENT_PROPS } = loadTemplateModule('shared/screenRules.js');

const NEW_TYPES = ['CardList', 'SignaturePad', 'NumberInput', 'ChipSelect', 'Accordion', 'StepWizard', 'StatusBadge', 'LocationCapture'];

const design = () => ({
  schemaVersion: '1.2',
  screen: { title: 'Visit', routeName: 'visit', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
  variables: [],
  dataSources: [],
  components: [
    { id: 'cmp_status01', type: 'StatusBadge', name: 'visitStatus', props: { value: 'Pending', tone: 'auto' } },
    {
      id: 'cmp_cards001',
      type: 'CardList',
      name: 'visitCards',
      props: { titleField: 'title', subtitleField: 'subtitle', statusField: 'status', keyField: 'id' },
      events: { onItemPress: 'wf_open0001' },
    },
    {
      id: 'cmp_wizard01',
      type: 'StepWizard',
      name: 'visitWizard',
      props: {
        steps: [
          { id: 'step_details', title: 'Details' },
          { id: 'step_sign', title: 'Sign' },
        ],
        validateSteps: true,
      },
      events: { onFinish: 'wf_save0001' },
      slots: {
        step_details: [
          { id: 'cmp_amount01', type: 'NumberInput', name: 'amountBox', props: { label: 'Amount', format: 'currency', required: true, min: 1, max: 100000 } },
          {
            id: 'cmp_chips001',
            type: 'ChipSelect',
            name: 'tagChips',
            props: { label: 'Tags', items: { source: 'static', items: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }, minSelections: 1, maxSelections: 2 },
          },
          {
            id: 'cmp_section1',
            type: 'Accordion',
            name: 'moreSection',
            props: { title: 'More', defaultOpen: false },
            children: [{ id: 'cmp_where001', type: 'LocationCapture', name: 'whereBox', props: { label: 'Location', required: true } }],
          },
        ],
        step_sign: [{ id: 'cmp_sign0001', type: 'SignaturePad', name: 'signPad', props: { label: 'Signature', required: true } }],
      },
    },
  ],
  workflows: [
    { id: 'wf_save0001', name: 'Save visit', start: 'act_valid001', nodes: [{ id: 'act_valid001', action: 'Validate', args: {} }] },
    { id: 'wf_open0001', name: 'Open visit', start: 'act_msg00001', nodes: [{ id: 'act_msg00001', action: 'ShowMessage', args: { kind: 'toast', message: 'Open' } }] },
  ],
});

/** Every component gets the master of its own type (the generator refuses components without one). */
function withMasters(d) {
  const ids = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
  const tag = (list) =>
    (list || []).forEach((c) => {
      c.masterComponentId = ids[c.type];
      tag(c.children);
      Object.values(c.slots || {}).forEach(tag);
    });
  tag(d.components);
  return {
    design: d,
    approved: Object.entries(ids).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' })),
  };
}

const project = (d, permissions = {}) => {
  const { design: tagged, approved } = withMasters(d);
  return {
    project: {
      projectId: 74,
      projectName: 'Inc 74',
      currentVersion: '1.0.0',
      expoSlug: 'inc74',
      androidPackage: 'com.mobilecode.inc74',
      apiBaseUrlDev: 'https://api.example.com',
      deviceSettings: { permissions },
    },
    screens: [{ screenId: 1, screenName: 'Visit', status: 'Active', designVersionNo: 1, design: tagged }],
    gateway: { operations: [] },
    approvedComponents: approved,
  };
};
const file = (r, p) => (r.files.find((f) => f.path === p) || {}).content;

describe('Increment 74 components: catalog and validator', () => {
  test('all eight are in the catalog, generated, and have an app component', () => {
    const fs = require('fs');
    const path = require('path');
    NEW_TYPES.forEach((t) => {
      expect(catalog.components[t]).toBeDefined();
      expect(catalog.components[t].generated).toBe(true);
      expect(fs.existsSync(path.join(__dirname, '../app-template/components', `${t}.jsx`))).toBe(true);
    });
    expect(catalog.components.Accordion.container).toBe('children');
    expect(catalog.components.StepWizard.container).toBe('slots');
  });

  test('a design using all of them is valid', () => {
    expect(validateDesign(design()).errors).toEqual([]);
  });

  test('Step Wizard: steps are checked and slots must match step ids', () => {
    const d = design();
    d.components[2].props.steps = [
      { id: 'step_details', title: 'Details' },
      { id: 'step_details', title: '' },
    ];
    const messages = validateDesign(d).errors.map((e) => e.message);
    expect(messages).toEqual(expect.arrayContaining(['Duplicate step id "step_details".', 'Step title is required.']));
    expect(messages.some((m) => /Slot "step_sign" is not valid/.test(m))).toBe(true);
  });

  test('Step Wizard cannot be nested in a Step Wizard; min/max sanity checks', () => {
    const d = design();
    d.components[2].slots.step_sign.push({ id: 'cmp_inner001', type: 'StepWizard', name: 'innerWizard', props: { steps: [{ id: 'step_x', title: 'X' }] } });
    d.components[2].slots.step_details[0].props.min = 10;
    d.components[2].slots.step_details[0].props.max = 5;
    const messages = validateDesign(d).errors.map((e) => e.message);
    expect(messages).toContain('A Step Wizard cannot be placed inside another Step Wizard.');
    expect(messages).toContain('Min value cannot be greater than Max value.');
  });
});

describe('Increment 74 components: shared screen rules and validation', () => {
  test('state, value wiring and events', () => {
    expect(baseState({ type: 'NumberInput', props: { defaultValue: 5 } })).toEqual({ value: 5, error: null });
    expect(baseState({ type: 'ChipSelect', props: {} })).toEqual({ value: [], error: null });
    expect(baseState({ type: 'SignaturePad', props: {} })).toEqual({ value: '', error: null });
    expect(baseState({ type: 'StepWizard', props: { steps: [{ id: 'step_a', title: 'A' }] } })).toEqual({ activeStep: 'step_a' });
    ['SignaturePad', 'NumberInput', 'ChipSelect', 'LocationCapture'].forEach((t) => expect(VALUE_INPUTS[t]).toBe('onChange'));
    NEW_TYPES.forEach((t) => catalog.components[t].events.forEach((e) => expect(EVENT_PROPS[t]).toHaveProperty(e)));
  });

  test('field rules', () => {
    const v = (type, rules, value) => validateValue({ type, label: 'X', rules }, value);
    expect(v('NumberInput', { required: true }, null)).toBe('X is required.');
    expect(v('NumberInput', { min: 10 }, 5)).toBe('X must be at least 10.');
    expect(v('NumberInput', { max: 10 }, 50)).toBe('X must be at most 10.');
    expect(v('NumberInput', { min: 1, max: 10 }, 5)).toBeNull();
    expect(v('ChipSelect', { minSelections: 2 }, ['a'])).toBe('Select at least 2.');
    expect(v('ChipSelect', { required: true }, [])).toBe('X is required.');
    expect(v('SignaturePad', { required: true }, '')).toMatch(/Please sign/);
    expect(v('SignaturePad', { required: true }, '<svg></svg>')).toBeNull();
    expect(v('LocationCapture', { required: true }, '')).toMatch(/capture it/);
  });

  test('Next validates only the current step ("<wizard>#<step>")', () => {
    const rules = fieldRules(design());
    const values = { cmp_amount01: 50, cmp_chips001: ['a'], cmp_where001: '12.9,77.5', cmp_sign0001: '' };
    const read = (id, prop) => (prop === 'value' ? values[id] : undefined);
    expect(validateFields(rules, 'cmp_wizard01#step_details', read).valid).toBe(true);
    const sign = validateFields(rules, 'cmp_wizard01#step_sign', read);
    expect(sign.valid).toBe(false);
    expect(Object.keys(sign.fieldErrors)).toEqual(['cmp_sign0001']);
    // A field inside a Collapsible Section belongs to its step too.
    values.cmp_where001 = '';
    expect(validateFields(rules, 'cmp_wizard01#step_details', read).fieldErrors.cmp_where001).toMatch(/required/);
    // The whole wizard (Validate step on the wizard) checks every step.
    expect(Object.keys(validateFields(rules, 'cmp_wizard01', read).fieldErrors).sort()).toEqual(['cmp_amount01', 'cmp_chips001', 'cmp_sign0001', 'cmp_where001']);
  });

  test('Reset form empties the new inputs with a value of their type', () => {
    expect(resetTargets(fieldRules(design()), null)).toEqual([
      { id: 'cmp_amount01', value: null },
      { id: 'cmp_chips001', value: [] },
      { id: 'cmp_where001', value: '' },
      { id: 'cmp_sign0001', value: '' },
    ]);
  });
});

describe('Increment 74 components: generated project', () => {
  const r = generateProject(project(design(), { location: true }));
  const screen = file(r, 'screens/visit.jsx') || r.files.find((f) => /^screens\/.*visit/i.test(f.path)).content;

  test('the screen compiles and wires the wizard, section and inputs', () => {
    expect(() => parse(screen, { sourceType: 'module', plugins: ['jsx'] })).not.toThrow();
    expect(screen).toMatch(/<StepWizard[\s\S]*onValidateStep=\{\(stepId\) => ctx\.host\.validate\("\w+#" \+ stepId\)\}/);
    expect(screen).toMatch(/["']step_details["']: \(/);
    expect(screen).toMatch(/<Accordion[\s\S]*<LocationCapture/);
    expect(screen).toMatch(/set\("\w+", 'activeStep', event\.stepId\)/);
    expect(screen).toMatch(/onFinish=\{\(event\) =>/);
    expect(screen).toMatch(/onItemPress=\{\(event\) =>/);
  });

  test('component files are shipped; Location Capture brings expo-location and its permission', () => {
    ['CardList', 'SignaturePad', 'NumberInput', 'ChipSelect', 'Accordion', 'StepWizard', 'StatusBadge', 'LocationCapture'].forEach((t) =>
      expect(file(r, `components/${t}.jsx`)).toBeDefined(),
    );
    expect(file(r, 'components/LocationCapture.web.jsx')).toBeDefined();
    const pkg = JSON.parse(file(r, 'package.json'));
    expect(pkg.dependencies['expo-location']).toBe('~58.0.18');
    const app = JSON.parse(file(r, 'app.json'));
    expect(JSON.stringify(app.expo.plugins)).toMatch(/expo-location/);
    expect(r.warnings.join(' ')).not.toMatch(/LocationCapture requires location/);
  });

  test('without the location permission the export warns', () => {
    const w = generateProject(project(design(), {}));
    expect(w.warnings.join(' ')).toMatch(/LocationCapture requires location permission/);
  });

  test('a project that does not use Location Capture gets neither the files nor the library', () => {
    const d = design();
    d.components[2].slots.step_details.splice(2, 1);
    const p = generateProject(project(d, {}));
    expect(file(p, 'components/LocationCapture.jsx')).toBeUndefined();
    expect(file(p, 'components/LocationCaptureView.jsx')).toBeUndefined();
    expect(JSON.parse(file(p, 'package.json')).dependencies['expo-location']).toBeUndefined();
  });
});
