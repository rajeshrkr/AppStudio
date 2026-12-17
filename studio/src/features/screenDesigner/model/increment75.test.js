import { describe, expect, test } from 'vitest';
import { runAction } from '@app-template/services/actions';
import { addStep, createWorkflow, edgesFor, stepSummary } from './workflowOps';
import { autoMatchOutputs, firstRowPath } from './dataSourceOps';
import { buildDetailFromProcedure, guessTitleColumn, iconFor, suggestDetailField } from './detailFromProcedure';
import { createNode, insertNode } from './treeOps';

const empty = () => ({
  schemaVersion: '1.2',
  screen: { title: 'S', routeName: 's', parameters: [] },
  components: [],
  dataSources: [],
  workflows: [],
  variables: [],
});

/** A host whose data source answers with `response` (or fails with `error`), recording messages. */
function fakeHost({ response, error } = {}) {
  const messages = [];
  return {
    messages,
    host: {
      callDataSource: async (id, ctx) => {
        if (error) {
          ctx.lastError = { message: error };
          return false;
        }
        ctx.lastResponse = response;
        return true;
      },
      showMessage: async (m) => messages.push(m),
    },
  };
}
const sp = (rows) => ({ resultSets: [{ rowCount: rows.length, columns: Object.keys(rows[0] || {}), rows }] });

describe('Call & check result step (one step for call + MsgCode + messages)', () => {
  test('success: toast with MsgDesc and the "next" edge', async () => {
    const { host, messages } = fakeHost({ response: sp([{ MsgCode: 0, MsgDesc: 'Saved.' }]) });
    expect(await runAction('CallAndCheck', { dataSourceId: 'bnd_x', successTitle: 'Done' }, { host })).toBe('next');
    expect(messages).toEqual([{ title: 'Done', message: 'Saved.', kind: 'toast' }]);
  });

  test('refused by the procedure: alert with MsgDesc, error text kept, "onError" edge', async () => {
    const { host, messages } = fakeHost({ response: sp([{ MsgCode: 1, MsgDesc: 'Already authorized.' }]) });
    const ctx = { host };
    expect(await runAction('CallAndCheck', { dataSourceId: 'bnd_x' }, ctx)).toBe('onError');
    expect(messages).toEqual([{ title: 'Could not complete', message: 'Already authorized.', kind: 'alert' }]);
    expect(ctx.lastError.message).toBe('Already authorized.');
  });

  test('call fails: "Cannot reach the server" with the server error', async () => {
    const { host, messages } = fakeHost({ error: 'Login failed for user.' });
    expect(await runAction('CallAndCheck', { dataSourceId: 'bnd_x' }, { host })).toBe('onError');
    expect(messages[0]).toMatchObject({ title: 'Cannot reach the server', message: 'Login failed for user.', kind: 'alert' });
  });

  test('custom fields, success value and quiet messages', async () => {
    const response = sp([{ Result: 'OK', Info: 'fine' }]);
    const a = {
      dataSourceId: 'bnd_x',
      codePath: '$.resultSets[0].rows[0].Result',
      successValue: 'OK',
      messagePath: '$.resultSets[0].rows[0].Info',
      onSuccess: 'none',
    };
    const ok = fakeHost({ response });
    expect(await runAction('CallAndCheck', a, { host: ok.host })).toBe('next');
    expect(ok.messages).toEqual([]);
    const missing = fakeHost({ response: sp([{ Other: 1 }]) });
    expect(await runAction('CallAndCheck', { dataSourceId: 'bnd_x', onFailure: 'toast' }, { host: missing.host })).toBe('onError');
    expect(missing.messages[0]).toMatchObject({ message: 'The response has no result code.', kind: 'toast' });
  });

  test('in the Actions editor: palette entry, defaults, edge names and summary', () => {
    const d = { ...empty(), dataSources: [{ id: 'bnd_save0001', kind: 'gateway', operationId: '2:dbo.Cert_Authorize_sp', inputs: [], outputs: [] }] };
    const wf = createWorkflow(d, 'Authorize');
    const r = addStep(wf.design, wf.workflowId, 'CallAndCheck', null, 'next');
    const node = r.design.workflows[0].nodes.find((n) => n.id === r.nodeId);
    expect(node.args).toEqual({ dataSourceId: 'bnd_save0001', onSuccess: 'toast', onFailure: 'alert' });
    expect(edgesFor('CallAndCheck').map((e) => e.label)).toEqual(['If successful', 'If not successful']);
    expect(stepSummary(node, r.design)).toBe('2:dbo.Cert_Authorize_sp · MsgCode = 0');
  });
});

describe('Match result columns to components', () => {
  const screen = () => {
    let d = empty();
    const add = (type, name, props = {}) => {
      const n = createNode(d, type);
      n.name = name;
      n.props = { ...n.props, ...props };
      d = insertNode(d, { parentId: null, slot: null }, d.components.length, n);
      return n;
    };
    const loc = add('DisplayField', 'locationField');
    const title = add('Text', 'certTitle');
    const period = add('DisplayField', 'periodField');
    const raised = add('DisplayField', 'whoRaised', { label: 'Raised by' });
    const list = add('CardList', 'pendingList');
    return { d, loc, title, period, raised, list };
  };

  test('by name, name without suffix, and label; Text gets "text"', () => {
    const { d, loc, title, period, raised } = screen();
    const r = autoMatchOutputs(d, ['CertID', 'CertTitle', 'Location', 'PeriodText', 'RaisedBy', 'Unmatched'], []);
    expect(r.added.map((m) => [m.column, m.name, m.property])).toEqual([
      ['CertTitle', 'certTitle', 'text'],
      ['Location', 'locationField', 'value'],
      ['PeriodText', 'periodField', 'value'],
      ['RaisedBy', 'whoRaised', 'value'],
    ]);
    expect(r.outputs).toContainEqual({ resultSet: 0, path: '$[0].Location', target: { component: loc.id, property: 'value' } });
    expect(r.outputs.find((o) => o.target.component === title.id).path).toBe('$[0].CertTitle');
    expect(r.outputs.some((o) => o.target.component === period.id)).toBe(true);
    expect(r.outputs.some((o) => o.target.component === raised.id)).toBe(true);
  });

  test('keeps existing outputs and never maps a component twice; lists are not single values', () => {
    const { d, loc, list } = screen();
    const existing = [{ resultSet: 0, path: '$[0].Site', target: { component: loc.id, property: 'value' } }];
    const r = autoMatchOutputs(d, ['Location', 'PendingList'], existing);
    expect(r.outputs[0]).toBe(existing[0]);
    expect(r.added.find((m) => m.componentId === loc.id)).toBeUndefined();
    expect(r.added.find((m) => m.componentId === list.id)).toBeUndefined();
    expect(firstRowPath('Week Year')).toBe('$[0]["Week Year"]');
  });
});

describe('Details from stored procedure', () => {
  const masters = { Container: 1, DisplayField: 2, Columns: 3, Text: 4 };
  const columns = ['CertID', 'CertTitle', 'Location', 'CertType', 'WeekYear', 'RaisedBy', 'PeriodText', 'WorkStatus', 'MsgCode'];

  test('suggestions: labels, icons, ID / MsgCode excluded, a title column', () => {
    expect(suggestDetailField('PeriodText')).toEqual({ column: 'PeriodText', label: 'Period', include: true, icon: 'calendar' });
    expect(suggestDetailField('CertID').include).toBe(false);
    expect(suggestDetailField('MsgCode').include).toBe(false);
    expect(iconFor('Location')).toBe('geo-alt');
    expect(iconFor('RaisedBy')).toBe('person');
    expect(guessTitleColumn(columns)).toBe('CertTitle');
  });

  test('builds a titled two-column card, bound fields and a screen-load data source with matched inputs', () => {
    const d0 = { ...empty(), screen: { title: 'S', routeName: 's', parameters: [{ name: 'certId', type: 'number' }] } };
    const r = buildDetailFromProcedure(d0, {
      operationId: '2:dbo.Cert_Get_sp',
      title: 'Certificate',
      parameters: [{ name: 'CertID', type: 'int' }],
      fields: columns.map(suggestDetailField),
      titleColumn: 'CertTitle',
      columns: 2,
      masters,
    });
    const card = r.design.components[0];
    expect(card.type).toBe('Container');
    expect(card.children.map((c) => c.type)).toEqual(['Text', 'Columns']);
    const cols = card.children[1];
    expect(cols.slots.col1.map((c) => c.props.label)).toEqual(['Location', 'Week year', 'Period']);
    expect(cols.slots.col2.map((c) => c.props.label)).toEqual(['Cert type', 'Raised by', 'Work status']);
    expect(cols.slots.col1[0].props.icon).toBe('geo-alt');
    expect(r.fieldIds).toHaveLength(6);
    const ds = r.design.dataSources[0];
    expect(ds).toMatchObject({ operationId: '2:dbo.Cert_Get_sp', loadOn: 'screenLoad' });
    expect(ds.inputs).toEqual([{ param: 'CertID', from: { type: 'screenParam', name: 'certId' } }]);
    expect(ds.outputs).toHaveLength(7);
    expect(ds.outputs[0]).toEqual({ resultSet: 0, path: '$[0].CertTitle', target: { component: card.children[0].id, property: 'text' } });
    // Every node carries its published master.
    expect([card, ...card.children, ...cols.slots.col1, ...cols.slots.col2].every((n) => n.masterComponentId)).toBe(true);
  });

  test('one column without labels or icons; missing masters are reported', () => {
    const r = buildDetailFromProcedure(empty(), {
      operationId: '2:dbo.Cert_Get_sp',
      fields: ['Location', 'WorkStatus'].map(suggestDetailField),
      columns: 1,
      showLabels: false,
      showIcons: false,
      masters,
    });
    const card = r.design.components[0];
    expect(card.children.map((c) => [c.type, c.props.label, c.props.icon])).toEqual([
      ['DisplayField', '', undefined],
      ['DisplayField', '', undefined],
    ]);
    expect(() => buildDetailFromProcedure(empty(), { operationId: 'x', fields: [suggestDetailField('Location')], masters: { Container: 1 } })).toThrow(
      /DisplayField/,
    );
  });
});
