import { describe, expect, test } from 'vitest';
import { validateDesign } from '../../../../../generator/src/validation/designValidator';
import { buildFormFromProcedure, labelFor, suggestField, typesNeeded } from './formFromProcedure';
import { allNodes } from './treeOps';
import { titleFromProcedure } from '../panels/FormFromProcedureDialog';

const PARAMS = [
  { name: 'EmployeeName', type: 'nvarchar', maxLength: 100, isOutput: false },
  { name: 'Salary', type: 'decimal', maxLength: 9, isOutput: false },
  { name: 'DepartmentID', type: 'int', maxLength: 4, isOutput: false },
  { name: 'JoinDate', type: 'date', maxLength: 3, isOutput: false },
  { name: 'IsActive', type: 'bit', maxLength: 1, isOutput: false },
  { name: 'Password', type: 'varchar', maxLength: 50, isOutput: false },
  { name: 'UserId', type: 'nvarchar', maxLength: 50, isOutput: false },
  { name: 'NewID', type: 'int', maxLength: 4, isOutput: true },
];
const MASTERS = { Container: 11, Button: 12, TextBox: 13, Dropdown: 14, Checkbox: 15, DatePicker: 16 };
const empty = () => ({
  schemaVersion: '1.2',
  screen: { title: 'Employee', routeName: 'employee', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
  variables: [],
  dataSources: [],
  components: [{ id: 'cmp_title001', type: 'Text', name: 'titleText', props: { text: 'Employee' } }],
  workflows: [],
});

describe('Field suggestions from procedure parameters', () => {
  test('labels read like words', () => {
    expect(labelFor('EmployeeName')).toBe('Employee name');
    expect(labelFor('DepartmentID')).toBe('Department');
    expect(labelFor('date_of_birth')).toBe('Date of birth');
    expect(labelFor('ID')).toBe('ID');
  });
  test('field type, length and inclusion follow the SQL parameter', () => {
    const f = PARAMS.map(suggestField);
    expect(f.map((x) => [x.param, x.kind, x.include])).toEqual([
      ['EmployeeName', 'text', true],
      ['Salary', 'number', true],
      ['DepartmentID', 'combo', true],
      ['JoinDate', 'date', true],
      ['IsActive', 'check', true],
      ['Password', 'password', true],
      ['UserId', 'text', false],
      ['NewID', 'combo', false],
    ]);
    expect(f[0].maxLength).toBe(100);
    expect(f[4].required).toBe(false);
    expect(typesNeeded(f)).toEqual(['Container', 'Button', 'TextBox', 'Dropdown', 'DatePicker', 'Checkbox']);
  });
  test('form name from the procedure name', () => {
    expect(titleFromProcedure('MobileCodeSample_Employee_Save_sp')).toBe('Employee');
    expect(titleFromProcedure('usp_SaveCustomerOrder')).toBe('Save customer order');
  });
});

describe('Generate form from stored procedure', () => {
  test('adds fields, button, data source and a bound Save action - and the design is valid', () => {
    const fields = PARAMS.map(suggestField);
    const r = buildFormFromProcedure(empty(), { operationId: '3:dbo.Employee_Save_sp', title: 'Employee', fields, masters: MASTERS });
    const d = r.design;
    const box = d.components[1];
    expect(box).toMatchObject({ id: r.containerId, type: 'Container', name: 'employeeForm', masterComponentId: 11 });
    expect(box.children.map((c) => [c.type, c.name, c.props.label || c.props.text])).toEqual([
      ['TextBox', 'employeeNameBox', 'Employee name'],
      ['TextBox', 'salaryBox', 'Salary'],
      ['Dropdown', 'departmentIDBox', 'Department'],
      ['DatePicker', 'joinDateDate', 'Join date'],
      ['Checkbox', 'isActiveCheck', 'Is active'],
      ['TextBox', 'passwordBox', 'Password'],
      ['Button', 'saveButton', 'Save'],
    ]);
    expect(box.children[0].props).toMatchObject({ required: true, maxLength: 100, inputType: 'text' });
    expect(box.children[1].props.inputType).toBe('number');
    expect(box.children[5].props.inputType).toBe('password');
    expect(allNodes(d).every(({ node }) => node.type === 'Text' || node.masterComponentId)).toBe(true);

    const ds = d.dataSources.find((x) => x.id === r.dataSourceId);
    expect(ds).toMatchObject({ kind: 'gateway', operationId: '3:dbo.Employee_Save_sp', loadOn: 'manual' });
    expect(ds.inputs.map((i) => i.param)).toEqual(['EmployeeName', 'Salary', 'DepartmentID', 'JoinDate', 'IsActive', 'Password']);
    expect(ds.inputs[0].from).toEqual({ type: 'component', id: box.children[0].id, property: 'value' });

    const wf = d.workflows.find((w) => w.id === r.workflowId);
    expect(wf.name).toBe('Save Employee');
    expect(box.children[6].events).toEqual({ onPress: r.workflowId });
    // Validate -> Call & check result -> Reset form; a failed check shows the "correct the fields" toast.
    const byId = Object.fromEntries(wf.nodes.map((n) => [n.id, n]));
    const validate = byId[wf.start];
    expect(validate).toMatchObject({ action: 'Validate', args: { container: r.containerId } });
    expect(byId[validate.onError]).toMatchObject({ action: 'ShowMessage', args: { kind: 'toast' } });
    const call = byId[validate.next];
    expect(call).toMatchObject({ action: 'CallAndCheck', args: { dataSourceId: r.dataSourceId, onSuccess: 'toast', onFailure: 'alert' } });
    expect(byId[call.next]).toMatchObject({ action: 'ResetForm', args: { container: r.containerId } });
    expect(wf.nodes).toHaveLength(4);

    expect(validateDesign(d).errors).toEqual([]);
  });
  test('refuses when a needed component is not published', () => {
    const fields = PARAMS.map(suggestField);
    expect(() => buildFormFromProcedure(empty(), { operationId: '3:dbo.X_sp', fields, masters: { Container: 1, Button: 2, TextBox: 3 } })).toThrow(/Dropdown/);
  });
  test('names stay unique when the form is generated twice', () => {
    const fields = PARAMS.slice(0, 1).map(suggestField);
    const a = buildFormFromProcedure(empty(), { operationId: '3:dbo.X_sp', title: 'Employee', fields, masters: MASTERS });
    const b = buildFormFromProcedure(a.design, { operationId: '3:dbo.X_sp', title: 'Employee', fields, masters: MASTERS });
    const names = allNodes(b.design).map((x) => x.node.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('employeeForm2');
    expect(validateDesign(b.design).errors).toEqual([]);
  });
});
