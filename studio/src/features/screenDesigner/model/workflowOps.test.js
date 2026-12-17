import { describe, expect, test } from 'vitest';
import {
  addStep,
  bindEvent,
  connect,
  createWorkflow,
  deleteWorkflow,
  formulaProblems,
  layoutWorkflow,
  removeStep,
  stepSummary,
  updateStep,
  workflowUsage,
  wouldCycle,
} from './workflowOps';

const base = () => ({
  schemaVersion: '1.2',
  screen: { title: 'T', routeName: 't', parameters: [{ name: 'orderId', type: 'number' }], events: { onLoad: null } },
  variables: [{ id: 'var_total', type: 'number', default: 0 }],
  dataSources: [{ id: 'bnd_save0001', kind: 'rest', method: 'POST', path: '/orders', inputs: [], outputs: [] }],
  components: [{ id: 'cmp_btn00001', type: 'Button', name: 'saveButton', props: { text: 'Save' } }],
  workflows: [],
});

describe('Action editor model (workflowOps)', () => {
  test('create an action, add steps in a chain and insert between them', () => {
    const created = createWorkflow(base(), 'Save order');
    const { workflowId } = created;
    let r = addStep(created.design, workflowId, 'Validate');
    const v = r.nodeId;
    r = addStep(r.design, workflowId, 'CallDataSource', v, 'next');
    const call = r.nodeId;
    r = addStep(r.design, workflowId, 'ShowMessage', v, 'next'); // inserted between Validate and Call
    const design = r.design;
    const wf = design.workflows[0];
    expect(wf.start).toBe(v);
    expect(wf.nodes.find((n) => n.id === v).next).toBe(r.nodeId);
    expect(wf.nodes.find((n) => n.id === r.nodeId).next).toBe(call);
    expect(wf.nodes.find((n) => n.id === call).args).toEqual({ dataSourceId: 'bnd_save0001' });
    expect(wf.nodes.every((n) => /^act_[a-z0-9]{8}$/.test(n.id))).toBe(true);
  });

  test('connect, loop detection, remove re-links, update drops edges the action cannot have', () => {
    const created = createWorkflow(base(), 'A');
    const { workflowId } = created;
    let design = created.design;
    const a = addStep(design, workflowId, 'Confirm');
    const b = addStep(a.design, workflowId, 'ShowMessage', a.nodeId);
    const c = addStep(b.design, workflowId, 'Navigate', b.nodeId);
    design = connect(c.design, workflowId, a.nodeId, 'onError', c.nodeId);
    const wf = design.workflows[0];
    expect(wouldCycle(wf, c.nodeId, a.nodeId)).toBe(true);
    expect(wouldCycle(wf, a.nodeId, c.nodeId)).toBe(false);
    const removed = removeStep(design, workflowId, b.nodeId).workflows[0];
    expect(removed.nodes.find((n) => n.id === a.nodeId).next).toBe(c.nodeId);
    const asCondition = updateStep(design, workflowId, a.nodeId, { action: 'Condition', args: { expr: 'true' } }).workflows[0];
    const cond = asCondition.nodes.find((n) => n.id === a.nodeId);
    expect(cond.next).toBeUndefined();
    expect(cond.onError).toBeUndefined();
  });

  test('events bind to actions; deleting an action clears them', () => {
    const { design, workflowId } = createWorkflow(base(), 'Save');
    let d = bindEvent(design, 'cmp_btn00001', 'onPress', workflowId);
    d = bindEvent(d, null, 'onLoad', workflowId);
    expect(workflowUsage(d, workflowId)).toEqual([
      { kind: 'screen', id: null, name: 'Screen', event: 'onLoad' },
      { kind: 'component', id: 'cmp_btn00001', name: 'saveButton', event: 'onPress' },
    ]);
    const gone = deleteWorkflow(d, workflowId);
    expect(gone.components[0].events).toBeUndefined();
    expect(gone.screen.events.onLoad).toBeNull();
  });

  test('layout flows down; failure branches open a column; loose steps are listed', () => {
    const wf = {
      start: 'act_a',
      nodes: [
        { id: 'act_a', action: 'Validate', next: 'act_b', onError: 'act_e' },
        { id: 'act_b', action: 'CallDataSource', next: 'act_c' },
        { id: 'act_c', action: 'ShowMessage' },
        { id: 'act_e', action: 'ShowMessage' },
        { id: 'act_z', action: 'Navigate' },
      ],
    };
    const { positions, unreachable } = layoutWorkflow(wf, { dx: 100, dy: 10 });
    expect(positions.act_a).toEqual({ x: 0, y: 10 });
    expect(positions.act_c).toEqual({ x: 0, y: 30 });
    expect(positions.act_e).toEqual({ x: 100, y: 20 });
    expect(unreachable).toEqual(['act_z']);
  });

  test('summaries and formula checks use the screen names', () => {
    const d = base();
    expect(stepSummary({ action: 'CallDataSource', args: { dataSourceId: 'bnd_save0001' } }, d)).toBe('POST /orders');
    expect(stepSummary({ action: 'SetProperty', args: { component: 'cmp_btn00001', property: 'text', value: { type: 'formula', expr: "'Saved'" } } }, d)).toBe(
      "saveButton.text = = 'Saved'",
    );
    expect(formulaProblems('saveButton.text = "x" and vars.total > params.orderId', d)).toEqual([]);
    expect(formulaProblems('saveButon.text', d)).toEqual(['Unknown name "saveButon" (no component with that name).']);
  });
});
