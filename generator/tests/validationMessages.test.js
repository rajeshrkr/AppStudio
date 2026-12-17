'use strict';

/**
 * Per-rule messages ("Message when empty" / "Message when invalid") and the "Must match field" rule,
 * in the shared validation code (generated app + Studio preview) and the design validator.
 */
const { validateDesign } = require('../src');
const { loadTemplateModule } = require('../src/shared/templateModule');

const { fieldRules, validateFields } = loadTemplateModule('validation.js');

const design = (passwordProps = {}, confirmProps = {}) => ({
  schemaVersion: '1.2',
  screen: { title: 'Sign up', routeName: 'sign-up', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
  variables: [],
  dataSources: [],
  components: [
    {
      id: 'cmp_pass0001',
      type: 'TextBox',
      name: 'passwordBox',
      props: { label: 'Password', inputType: 'password', required: true, minLength: 8, ...passwordProps },
    },
    {
      id: 'cmp_conf0001',
      type: 'TextBox',
      name: 'confirmBox',
      props: { label: 'Confirm password', inputType: 'password', required: true, matchField: 'cmp_pass0001', ...confirmProps },
    },
  ],
  workflows: [],
});
const run = (d, values) => validateFields(fieldRules(d), null, (id, prop) => (prop === 'value' ? values[id] : undefined));

describe('Validation messages', () => {
  test('default messages per rule', () => {
    expect(run(design(), { cmp_pass0001: '', cmp_conf0001: '' }).fieldErrors).toEqual({
      cmp_pass0001: 'Password is required.',
      cmp_conf0001: 'Confirm password is required.',
    });
    expect(run(design(), { cmp_pass0001: 'short', cmp_conf0001: 'short' }).fieldErrors.cmp_pass0001).toBe('Password needs at least 8 characters.');
  });

  test('"Message when empty" is used only for an empty field; "Message when invalid" for the other rules', () => {
    const d = design({ requiredMessage: 'Choose a password.', validationMessage: 'Use 8 or more characters.' });
    expect(run(d, { cmp_pass0001: '', cmp_conf0001: '' }).fieldErrors.cmp_pass0001).toBe('Choose a password.');
    expect(run(d, { cmp_pass0001: 'short', cmp_conf0001: 'short' }).fieldErrors.cmp_pass0001).toBe('Use 8 or more characters.');
  });

  test('an existing "Validation message" alone still covers every rule (unchanged behaviour)', () => {
    const d = design({ validationMessage: 'Check the password.' });
    expect(run(d, { cmp_pass0001: '', cmp_conf0001: '' }).fieldErrors.cmp_pass0001).toBe('Check the password.');
  });
});

describe('Must match field', () => {
  test('fails when the two values differ, passes when they match', () => {
    const d = design();
    const bad = run(d, { cmp_pass0001: 'Secret@123', cmp_conf0001: 'Secret@124' });
    expect(bad.valid).toBe(false);
    expect(bad.fieldErrors.cmp_conf0001).toBe('Confirm password must match Password.');
    const ok = run(d, { cmp_pass0001: 'Secret@123', cmp_conf0001: 'Secret@123' });
    expect(ok).toEqual({ valid: true, fieldErrors: { cmp_pass0001: null, cmp_conf0001: null }, cellErrors: {} });
  });

  test('uses "Message when invalid" when set', () => {
    const d = design({}, { validationMessage: 'The passwords do not match.' });
    expect(run(d, { cmp_pass0001: 'Secret@123', cmp_conf0001: 'x' }).fieldErrors.cmp_conf0001).toBe('The passwords do not match.');
  });

  test('the validator checks the referenced field', () => {
    expect(validateDesign(design()).errors).toEqual([]);
    const self = validateDesign(design({}, { matchField: 'cmp_conf0001' }));
    expect(self.errors.map((e) => e.field)).toContain('/components/1/props/matchField');
    expect(validateDesign(design({}, { matchField: 'cmp_missing1' })).valid).toBe(false);
  });
});
