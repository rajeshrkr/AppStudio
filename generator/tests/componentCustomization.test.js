'use strict';

/**
 * Built-in components edited in the component library (Admin): labels, defaults, hidden, choices (configure);
 * added properties, events and edited code (extend). A project gets them through its library version:
 * componentCustomizations = { [masterComponentId]: customization }.
 */
const { parse } = require('@babel/parser');
const { validateDesign, customizationProblems, customizedPropDefs, customizedEvents, standardComponentSource, COMPONENT_TYPES } = require('../src');
const { generateProject } = require('../src/generator/projectGenerator');

const TEXTBOX = { propDefs: COMPONENT_TYPES.TextBox.propDefs, events: COMPONENT_TYPES.TextBox.events };
const BUTTON = { propDefs: COMPONENT_TYPES.Button.propDefs, events: COMPONENT_TYPES.Button.events };

const textBoxCustom = {
  props: { placeholder: { label: 'Hint', default: 'Mobile number' }, pattern: { hidden: true }, inputType: { options: ['text', 'phone'], default: 'phone' } },
  addedProps: [
    { key: 'countryCode', label: 'Country code', editor: 'select', options: ['+91', '+971'], default: '+91' },
    { key: 'maskDigits', label: 'Mask digits', editor: 'boolean', default: false },
  ],
  events: [{ key: 'onLongPress', label: 'long pressed' }],
};

describe('Customization rules', () => {
  test('a good customization has no problems', () => {
    expect(customizationProblems(textBoxCustom, TEXTBOX)).toEqual([]);
    expect(customizationProblems(null, TEXTBOX)).toEqual([]);
  });

  test('wrong customizations are explained', () => {
    const problems = (c, base = TEXTBOX) => customizationProblems(c, base).map((p) => `${p.field}: ${p.message}`);
    expect(problems({ props: { nothing: { label: 'x' } } })).toEqual(['props.nothing: "nothing" is not a property of this component.']);
    expect(problems({ props: { text: { hidden: true } } }, BUTTON)[0]).toMatch(/^props\.text\.hidden: ".+" is required and cannot be hidden\.$/);
    expect(problems({ props: { inputType: { options: ['text', 'phone'], default: 'email' } } })[0]).toMatch(/Default must be one of: text, phone/);
    expect(problems({ props: { inputType: { options: ['phone'] } } })[0]).toMatch(/standard default "text" is not among the choices/);
    expect(problems({ props: { placeholder: { options: ['a'] } } })[0]).toMatch(/Only a list property has choices/);
    expect(problems({ addedProps: [{ key: 'placeholder', label: 'P', editor: 'text' }] })[0]).toMatch(/already a property/);
    expect(problems({ addedProps: [{ key: 'value', label: 'V', editor: 'text' }] })[0]).toMatch(/already a property/);
    expect(problems({ addedProps: [{ key: 'Max Amount', label: 'M', editor: 'number' }] })[0]).toMatch(/camelCase/);
    expect(problems({ addedProps: [{ key: 'maxAmount', label: 'M', editor: 'number', default: 'ten' }] })[0]).toMatch(/Default must be a number/);
    expect(problems({ addedProps: [{ key: 'tone', label: 'T', editor: 'select', options: [] }] })[0]).toMatch(/at least one choice/);
    expect(problems({ addedProps: [{ key: 'x1', label: 'X', editor: 'script' }] })[0]).toMatch(/Type must be one of/);
    expect(problems({ events: [{ key: 'onPress', label: 'pressed' }] }, BUTTON)[0]).toMatch(/already an event/);
    expect(problems({ events: [{ key: 'longPress', label: 'x' }] })[0]).toMatch(/"on" and a capital letter/);
    expect(problems({ source: 'const x = 1;' })[0]).toMatch(/export the component/);
  });

  test('applied: labels, defaults, choices, hidden kept with a flag, added properties and events at the end', () => {
    const defs = customizedPropDefs(COMPONENT_TYPES.TextBox.propDefs, textBoxCustom);
    const byKey = Object.fromEntries(defs.map((d) => [d.key, d]));
    expect(byKey.placeholder).toMatchObject({ label: 'Hint', default: 'Mobile number' });
    expect(byKey.pattern.hidden).toBe(true);
    expect(byKey.inputType).toMatchObject({ options: ['text', 'phone'], default: 'phone' });
    expect(defs.slice(-2).map((d) => [d.key, d.custom])).toEqual([['countryCode', true], ['maskDigits', true]]);
    expect(customizedEvents(COMPONENT_TYPES.TextBox.events, textBoxCustom)).toEqual([...COMPONENT_TYPES.TextBox.events, 'onLongPress']);
  });
});

// ---------------------------------------------------------------- design check and generated app
const design = (props = {}, events = {}) => ({
  schemaVersion: '1.2',
  screen: { title: 'Register', routeName: 'register', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
  variables: [],
  dataSources: [],
  components: [
    { id: 'cmp_mobile01', type: 'TextBox', name: 'txtMobileNo', masterComponentId: 60, props: { label: 'Mobile', ...props }, events },
    { id: 'cmp_plain001', type: 'TextBox', name: 'txtName', masterComponentId: 2, props: { label: 'Name' } },
  ],
  workflows: [{ id: 'wf_long0001', name: 'Show hint', start: 'act_msg00001', nodes: [{ id: 'act_msg00001', action: 'ShowMessage', args: { kind: 'toast', message: 'Long press' } }] }],
});
const approved = [
  { ComponentID: 2, AdapterKey: 'TextBox', PublishStatus: 'Published', SourceType: 'BuiltIn' },
  { ComponentID: 60, AdapterKey: 'TextBox', PublishStatus: 'Published', SourceType: 'BuiltIn' },
];
const EDITED = `${standardComponentSource('TextBox')}\n// Edited in the component library: country code before the number.\n`;
const generate = (d, customizations) =>
  generateProject({
    project: { projectId: 33, projectName: 'Register', currentVersion: '1.0.0', expoSlug: 'register', androidPackage: 'com.tet.register', apiBaseUrlDev: 'https://api.example.com', deviceSettings: { permissions: {} } },
    screens: [{ screenId: 1, screenName: 'Register', status: 'Active', designVersionNo: 1, design: d }],
    gateway: { operations: [] },
    approvedComponents: approved,
    componentCustomizations: customizations,
  });

describe('Design check and generated app with customized components', () => {
  const d = design({ countryCode: '+971', maskDigits: true }, { onLongPress: 'wf_long0001' });

  test('added properties and events are allowed only on components of the customized master', () => {
    expect(validateDesign(d, { customizations: { 60: textBoxCustom } }).errors).toEqual([]);
    const without = validateDesign(d).errors.map((e) => e.message);
    expect(without).toEqual(expect.arrayContaining(['Property "countryCode" is not allowed on TextBox.', 'Event "onLongPress" is not supported by TextBox.']));
    // The other text box (master 2) does not get them.
    const other = design();
    other.components[1].props.countryCode = '+91';
    expect(validateDesign(other, { customizations: { 60: textBoxCustom } }).errors.map((e) => e.message)).toEqual(['Property "countryCode" is not allowed on TextBox.']);
    // Changed choices apply to saved values too.
    expect(validateDesign(design({ countryCode: '+1' }), { customizations: { 60: textBoxCustom } }).errors[0].message).toMatch(/Country code must be one of: \+91, \+971/);
  });

  test('generated screen passes added properties and wires the added event to its action', () => {
    const r = generate(d, { 60: textBoxCustom });
    const screen = r.files.find((f) => f.path === 'screens/register.jsx').content;
    expect(() => parse(screen, { sourceType: 'module', plugins: ['jsx'] })).not.toThrow();
    expect(screen).toMatch(/countryCode="\+971"/);
    expect(screen).toMatch(/^\s+maskDigits$/m); // true: written as a bare attribute
    expect(screen).toMatch(/onLongPress=\{\(event\) => logic\.\w+\(\{ \.\.\.ctx, event: event \|\| \{\} \}\)\}/);
    // Standard code when nothing was edited.
    expect(r.files.find((f) => f.path === 'components/TextBox.jsx').content).toBe(standardComponentSource('TextBox'));
    expect(r.manifest.editedComponents).toBeUndefined();
  });

  test('edited code replaces the component file in the app; the manifest says so', () => {
    const r = generate(d, { 60: { ...textBoxCustom, source: EDITED } });
    expect(r.files.find((f) => f.path === 'components/TextBox.jsx').content).toBe(EDITED);
    expect(r.manifest.editedComponents).toEqual([{ file: 'components/TextBox.jsx', type: 'TextBox', masterComponentIds: [60] }]);
  });

  test('two different edited codes for the same component file stop the generation', () => {
    const two = design({ countryCode: '+91' }, { onLongPress: 'wf_long0001' });
    expect(() => generate(two, { 60: { ...textBoxCustom, source: EDITED }, 2: { source: `${EDITED}// other\n` } })).toThrow(/cannot be generated/);
  });

  test('edited code with what looks like a secret is refused, like any generated file', () => {
    const leaky = `${EDITED}\nconst key = "AKIAIOSFODNN7EXAMPLE";\n`;
    expect(() => generate(d, { 60: { ...textBoxCustom, source: leaky } })).toThrow(/secrets/);
  });
});
