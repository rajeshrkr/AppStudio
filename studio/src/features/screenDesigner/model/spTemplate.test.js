import { describe, expect, test } from 'vitest';
import { validateDesign } from '../../../../../generator/src/validation/designValidator';
import { addStep, createWorkflow, insertSpCallTemplate } from './workflowOps';
import { responseFieldsFor, rememberResultColumns, rowPath } from './responseFields';

const base = () => ({
  schemaVersion: '1.2',
  screen: { title: 'Employee', routeName: 'employee', isInitial: true, parameters: [], events: { onLoad: null, onFocus: null } },
  variables: [],
  dataSources: [{ id: 'bnd_save0001', kind: 'gateway', operationId: '3:dbo.Employee_Save_sp', inputs: [], outputs: [], loadOn: 'manual' }],
  components: [
    {
      id: 'cmp_form0001',
      type: 'Container',
      name: 'formBox',
      props: {},
      children: [{ id: 'cmp_name0001', type: 'TextBox', name: 'nameBox', props: { label: 'Name', required: true } }],
    },
  ],
  workflows: [],
});

/** Follows the edges from the action's start and returns the visited actions in order. */
const walk = (wf, edgeOrder = ['next', 'nextTrue']) => {
  const byId = new Map(wf.nodes.map((n) => [n.id, n]));
  const out = [];
  let id = wf.start;
  while (id && byId.has(id)) {
    const n = byId.get(id);
    out.push(n.action);
    id = edgeOrder.map((k) => n[k]).find(Boolean);
  }
  return out;
};

describe('Call SP with standard handling', () => {
  test('builds the full chain in an empty action, and the design stays valid', () => {
    const { design: d0, workflowId } = createWorkflow(base(), 'Save employee');
    const { design, nodeId } = insertSpCallTemplate(d0, workflowId, null, 'next', { dataSourceId: 'bnd_save0001', resetForm: true, container: 'cmp_form0001' });
    const wf = design.workflows[0];
    expect(wf.start).toBe(nodeId);
    expect(walk(wf)).toEqual(['Validate', 'CallDataSource', 'ResponseCondition', 'ShowMessage', 'ResetForm']);
    const byId = new Map(wf.nodes.map((n) => [n.id, n]));
    const check = wf.nodes.find((n) => n.action === 'ResponseCondition');
    expect(check.args).toEqual({ path: '$.resultSets[0].rows[0].MsgCode', operator: 'equals', value: '0' });
    const fail = byId.get(check.nextFalse);
    expect(fail.args.message).toEqual({ type: 'response', path: '$.resultSets[0].rows[0].MsgDesc' });
    expect(fail.next).toBeUndefined(); // the branch ends the action; no Stop step needed
    expect(wf.nodes.some((n) => n.action === 'StopWorkflow')).toBe(false);
    const call = wf.nodes.find((n) => n.action === 'CallDataSource');
    expect(byId.get(call.onError).args.message).toEqual({ type: 'formula', expr: 'error.message' });
    expect(wf.nodes.find((n) => n.action === 'ResetForm').args).toEqual({ container: 'cmp_form0001' });
    expect(validateDesign(design).errors).toEqual([]);
  });

  test('inserted after a step, the old continuation follows the success path', () => {
    const { design: d0, workflowId } = createWorkflow(base(), 'Save');
    const a = addStep(d0, workflowId, 'Confirm');
    const b = addStep(a.design, workflowId, 'Navigate', a.nodeId);
    const { design } = insertSpCallTemplate(b.design, workflowId, a.nodeId, 'next', { dataSourceId: 'bnd_save0001', validate: false });
    const wf = design.workflows[0];
    expect(walk(wf)).toEqual(['Confirm', 'CallDataSource', 'ResponseCondition', 'ShowMessage', 'Navigate']);
  });

  test('without a data source it refuses', () => {
    const { design, workflowId } = createWorkflow(base(), 'X');
    expect(() => insertSpCallTemplate(design, workflowId, null, 'next', {})).toThrow(/data source/);
  });
});

describe('Response field picker', () => {
  test('offers the remembered SP columns of the action, then MsgCode / MsgDesc', () => {
    const { design: d0, workflowId } = createWorkflow(base(), 'Save');
    const { design } = insertSpCallTemplate(d0, workflowId, null, 'next', { dataSourceId: 'bnd_save0001' });
    rememberResultColumns('3', '3:dbo.Employee_Save_sp', [{ columns: ['MsgCode', 'MsgDesc', 'EmployeeID'], rows: [] }]);
    const fields = responseFieldsFor(design, design.workflows[0], '3');
    expect(fields.map((f) => f.path)).toEqual([rowPath('MsgCode'), rowPath('MsgDesc'), rowPath('EmployeeID')]);
    expect(fields[2]).toEqual({ path: '$.resultSets[0].rows[0].EmployeeID', label: 'EmployeeID', group: 'dbo.Employee_Save_sp' });
  });
});

describe('Fill options from a stored procedure', () => {
  const withCombo = () => {
    const d = base();
    d.components[0].children.push({
      id: 'cmp_dept0001',
      type: 'Dropdown',
      name: 'deptBox',
      props: { label: 'Department', options: { source: 'static', items: [{ value: '1', label: 'A' }] } },
    });
    return d;
  };
  test('adds a data source that loads the options when the screen opens', async () => {
    const { fillOptionsFromProcedure, sourceFilling } = await import('./dataSourceOps');
    const { design, dataSourceId } = fillOptionsFromProcedure(withCombo(), 'cmp_dept0001', {
      operationId: '3:dbo.Department_List_sp',
      valueField: 'DepartmentID',
      displayField: 'DepartmentName',
    });
    const ds = design.dataSources.find((d) => d.id === dataSourceId);
    expect(ds).toMatchObject({ kind: 'gateway', operationId: '3:dbo.Department_List_sp', loadOn: 'screenLoad', inputs: [] });
    expect(ds.outputs).toEqual([{ resultSet: 0, path: '$', target: { component: 'cmp_dept0001', property: 'options' } }]);
    expect(sourceFilling(design, 'cmp_dept0001').id).toBe(dataSourceId);
    const combo = design.components[0].children[1];
    expect(combo.props).toMatchObject({ valueField: 'DepartmentID', displayField: 'DepartmentName', options: { source: 'static', items: [] } });
    expect(validateDesign(design).errors).toEqual([]);
  });
  test('changing the procedure reuses the same data source', async () => {
    const { fillOptionsFromProcedure } = await import('./dataSourceOps');
    const first = fillOptionsFromProcedure(withCombo(), 'cmp_dept0001', { operationId: '3:dbo.A_sp', valueField: 'ID', displayField: 'Name' });
    const second = fillOptionsFromProcedure(first.design, 'cmp_dept0001', { operationId: '3:dbo.B_sp', valueField: 'Code', displayField: 'Text' });
    expect(second.dataSourceId).toBe(first.dataSourceId);
    expect(second.design.dataSources).toHaveLength(2);
    expect(second.design.dataSources[1].operationId).toBe('3:dbo.B_sp');
  });
});

describe('Copy / paste steps', () => {
  test('pastes a copy after the selected step, with its settings but not its connections', async () => {
    const { insertStepCopy } = await import('./workflowOps');
    const { design: d0, workflowId } = createWorkflow(base(), 'Save');
    const a = addStep(d0, workflowId, 'Validate');
    const b = addStep(a.design, workflowId, 'Navigate', a.nodeId);
    const copied = { action: 'ShowMessage', args: { kind: 'toast', message: 'Hello' } };
    const r = insertStepCopy(b.design, workflowId, copied, a.nodeId, 'next');
    const wf = r.design.workflows[0];
    expect(walk(wf)).toEqual(['Validate', 'ShowMessage', 'Navigate']);
    const pasted = wf.nodes.find((n) => n.id === r.nodeId);
    expect(pasted.args).toEqual({ kind: 'toast', message: 'Hello' });
    expect(pasted.args).not.toBe(copied.args);
    expect(validateDesign(r.design).errors).toEqual([]);
  });
  test('reports references the screen does not have (pasted from another screen)', async () => {
    const { missingReferences } = await import('./workflowOps');
    expect(missingReferences(base(), { dataSourceId: 'bnd_save0001' })).toEqual([]);
    expect(missingReferences(base(), { dataSourceId: 'bnd_other001', message: { type: 'component', id: 'cmp_gone0001', property: 'value' } })).toEqual([
      'bnd_other001',
      'cmp_gone0001',
    ]);
  });
});
