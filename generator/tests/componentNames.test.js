'use strict';

/**
 * Generated code uses the component names typed in the Studio (txtMobileNo), not the Studio ids (cmp_...):
 * screen state, field rules, action steps and data calls. Names: letters and digits only, no spaces or special
 * characters, small first letter, at most 40 characters, not a reserved word, unique on the screen.
 */
const { parse } = require('@babel/parser');
const { validateDesign } = require('../src');
const { generateProject } = require('../src/generator/projectGenerator');
const { withComponentNames } = require('../src/generator/componentNames');
const { loadTemplateModule } = require('../src/shared/templateModule');

const rules = loadTemplateModule('shared/componentNameRules.js');

const design = (name = 'txtMobileNo') => ({
  schemaVersion: '1.2',
  screen: { title: 'Register', routeName: 'register', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
  variables: [{ id: 'var_mobile', name: 'mobile', type: 'string', defaultValue: '' }],
  dataSources: [],
  components: [
    {
      id: 'cmp_card0001',
      type: 'Container',
      name: 'cntDetails',
      masterComponentId: 1,
      props: {},
      children: [
        { id: 'cmp_mobile01', type: 'TextBox', name, masterComponentId: 2, props: { label: 'Mobile No', required: true, maxLength: 10 } },
        { id: 'cmp_msg00001', type: 'DisplayField', name: 'lblMessage', masterComponentId: 3, props: { label: 'Message' } },
      ],
    },
    { id: 'cmp_save0001', type: 'Button', name: 'btnSubmit', masterComponentId: 4, props: { text: 'Submit' }, events: { onPress: 'wf_save0001' } },
  ],
  workflows: [
    {
      id: 'wf_save0001',
      name: 'Submit',
      start: 'act_val00001',
      nodes: [
        { id: 'act_val00001', action: 'Validate', args: { container: 'cmp_card0001' }, next: 'act_set00001' },
        { id: 'act_set00001', action: 'SetProperty', args: { component: 'cmp_msg00001', property: 'value', value: { type: 'component', id: 'cmp_mobile01', property: 'value' } }, next: 'act_var00001' },
        { id: 'act_var00001', action: 'SetVariable', args: { variable: 'var_mobile', value: { type: 'component', id: 'cmp_mobile01', property: 'value' } } },
      ],
    },
  ],
});
const generate = (d) =>
  generateProject({
    project: { projectId: 31, projectName: 'Register', currentVersion: '1.0.0', expoSlug: 'register', androidPackage: 'com.tet.register', apiBaseUrlDev: 'https://api.example.com', deviceSettings: { permissions: {} } },
    screens: [{ screenId: 1, screenName: 'Register', status: 'Active', designVersionNo: 1, design: d }],
    gateway: { operations: [] },
    approvedComponents: ['Container', 'TextBox', 'DisplayField', 'Button'].map((t, i) => ({ ComponentID: i + 1, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' })),
  });

describe('Generated code uses component names', () => {
  test('state, field rules and steps use txtMobileNo; the Studio id is only in a comment', () => {
    expect(validateDesign(design()).errors).toEqual([]);
    const r = generate(design());
    const logic = r.files.find((f) => f.path === 'screens/register.logic.js').content;
    expect(() => parse(logic, { sourceType: 'module' })).not.toThrow();
    expect(logic).toMatch(/txtMobileNo: "txtMobileNo", \/\/ Text Box \(Studio id cmp_mobile01\)/);
    expect(logic).toMatch(/components: \{[\s\S]*txtMobileNo: \{"error":null,"value":""\}/);
    expect(logic).toMatch(/"ancestors":\["cntDetails"\],"id":"txtMobileNo"/);
    expect(logic).toMatch(/"container":"cntDetails"/);
    expect(logic).toMatch(/"component":"lblMessage"/);
    // Outside the reference comments, no Studio id is left.
    const withoutComments = logic.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(withoutComments).not.toMatch(/cmp_[a-z0-9]{8}/);
    const screen = r.files.find((f) => f.path === 'screens/register.jsx').content;
    expect(screen).not.toMatch(/cmp_[a-z0-9]{8}/);
    expect(screen).toMatch(/testID="txtMobileNo"/);
  });

  test('the Studio design itself is not changed; wizard steps ("id#step") follow the name', () => {
    const d = design();
    d.components.push({ id: 'cmp_wizard01', type: 'StepWizard', name: 'wizRegister', props: {}, slots: { step_a: [] } });
    d.workflows[0].nodes.push({ id: 'act_go000001', action: 'SetProperty', args: { component: 'cmp_wizard01#step_a', property: 'visible', value: { type: 'literal', value: true } } });
    const before = JSON.stringify(d);
    const { design: named, studioIds } = withComponentNames(d);
    expect(JSON.stringify(d)).toBe(before);
    expect(named.workflows[0].nodes[3].args.component).toBe('wizRegister#step_a');
    expect(named.components[0].children[0].id).toBe('txtMobileNo');
    expect(studioIds.get('txtMobileNo')).toBe('cmp_mobile01');
    expect(named.variables[0].id).toBe('var_mobile'); // variables already use their name (vars.mobile)
  });
});

describe('Component name rules (Studio Name field and the design check)', () => {
  test.each([
    ['txtMobileNo', null],
    ['btnSubmit2', null],
    ['txt Mobile No', /No spaces/],
    ['txt-mobile', /Only letters and digits/],
    ['txt_mobile', /Only letters and digits/],
    ['mobile@no', /Only letters and digits/],
    ['TxtMobileNo', /Start with a small letter, e\.g\. "txtMobileNo"/],
    ['1stName', /Start with a small letter/],
    ['a'.repeat(41), /At most 40/],
    ['delete', /reserved word/],
    ['constructor', /reserved word/],
    ['', /Enter a name/],
  ])('%j', (name, expected) => {
    const problem = rules.componentNameProblem(name);
    if (expected === null) expect(problem).toBeNull();
    else expect(problem).toMatch(expected);
  });

  test('a design with a bad name is refused before anything is generated', () => {
    const errors = validateDesign(design('txt Mobile')).errors;
    expect(errors).toEqual([expect.objectContaining({ message: expect.stringMatching(/Component name "txt Mobile": No spaces/) })]);
    expect(() => generate(design('mobile-no'))).toThrow();
  });

  test('typing drops spaces and special characters; new names are valid and unique', () => {
    expect(rules.cleanComponentName('txt Mobile-No#1')).toBe('txtMobileNo1');
    expect(rules.freeComponentName('TextBox', ['textBox1'], { numbered: true })).toBe('textBox2');
    expect(rules.freeComponentName('Mobile No', [])).toBe('mobileNo');
    expect(rules.freeComponentName('delete', [])).toBe('deleteField');
    expect(rules.freeComponentName('2024 Total', [])).toBe('item2024Total');
    const long = rules.freeComponentName('Very long customer billing address line number', []);
    expect(rules.componentNameProblem(long)).toBeNull();
  });
});
