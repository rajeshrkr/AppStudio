'use strict';

/**
 * Reset form step: validator rules and the shared field-reset helper (services/validation.js),
 * which the generated app and the Studio preview both use through host.resetFields().
 */
const { validateDesign } = require('../src');
const { loadTemplateModule } = require('../src/shared/templateModule');

const { fieldRules, resetTargets } = loadTemplateModule('validation.js');

const design = (resetArgs = {}) => ({
  schemaVersion: '1.2',
  screen: { title: 'Form', routeName: 'form', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
  variables: [],
  dataSources: [],
  components: [
    {
      id: 'cmp_box00001',
      type: 'Container',
      name: 'formBox',
      props: {},
      children: [
        { id: 'cmp_name0001', type: 'TextBox', name: 'nameBox', props: { label: 'Name', required: true } },
        { id: 'cmp_dept0001', type: 'Dropdown', name: 'deptBox', props: { label: 'Department', options: { source: 'static', items: [] } } },
        { id: 'cmp_agree001', type: 'Checkbox', name: 'agreeBox', props: { text: 'I agree' } },
      ],
    },
    { id: 'cmp_note0001', type: 'TextBox', name: 'noteBox', props: { label: 'Note' } },
    { id: 'cmp_btn00001', type: 'Button', name: 'clearButton', props: { text: 'Clear' }, events: { onPress: 'wf_clear001' } },
  ],
  workflows: [{ id: 'wf_clear001', name: 'Clear', start: 'act_reset001', nodes: [{ id: 'act_reset001', action: 'ResetForm', args: resetArgs }] }],
});

describe('Reset form step', () => {
  test('is a valid step for the whole screen or a container', () => {
    expect(validateDesign(design()).errors).toEqual([]);
    expect(validateDesign(design({ container: 'cmp_box00001' })).errors).toEqual([]);
  });

  test('rejects a container that does not exist', () => {
    const r = validateDesign(design({ container: 'cmp_missing1' }));
    expect(r.valid).toBe(false);
    expect(r.errors.map((e) => e.field)).toContain('/workflows/0/nodes/0/args/container');
  });

  test('needs schema 1.2', () => {
    const d = design();
    d.schemaVersion = '1.0';
    expect(
      validateDesign(d)
        .errors.map((e) => e.message)
        .join(' '),
    ).toMatch(/ResetForm requires schemaVersion 1.2/);
  });

  test('empties each field with a value of its own type', () => {
    const rules = fieldRules(design());
    expect(resetTargets(rules, null)).toEqual([
      { id: 'cmp_name0001', value: '' },
      { id: 'cmp_dept0001', value: null },
      { id: 'cmp_agree001', value: false },
      { id: 'cmp_note0001', value: '' },
    ]);
  });

  test('can be limited to the fields of one container', () => {
    const rules = fieldRules(design());
    expect(resetTargets(rules, 'cmp_box00001').map((t) => t.id)).toEqual(['cmp_name0001', 'cmp_dept0001', 'cmp_agree001']);
  });
});
