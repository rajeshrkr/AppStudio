import { methodLabel } from '@app-template/shared/pluginCatalog';
/**
 * Pure operations on a screen's actions (Design JSON "workflows", FR-WF-001..005) for the Action editor.
 * The Studio says "action" for a workflow and "step" for a workflow node; the JSON keeps workflow/node.
 */
import { checkFormula } from '@app-template/services/expression';
import { allNodes } from './treeOps';
import { appVariableNames } from '../../../shared/appVariables/projectAppVariables';

/** Open link step: what each kind opens on the phone. */
export const LINK_LABELS = { call: 'Call', whatsapp: 'WhatsApp', sms: 'SMS', email: 'E-mail', web: 'Open web page', map: 'Show on map', upi: 'Pay by UPI' };

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const clone = (v) => JSON.parse(JSON.stringify(v));

function randomId(prefix, taken) {
  for (;;) {
    let s = '';
    for (let i = 0; i < 8; i += 1) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    if (!taken.has(`${prefix}${s}`)) return `${prefix}${s}`;
  }
}

const allWorkflowIds = (design) => new Set((design.workflows || []).map((w) => w.id));
const allStepIds = (design) => new Set((design.workflows || []).flatMap((w) => (w.nodes || []).map((n) => n.id)));

/** Step types in palette order, with the words the Studio shows. */
export const STEP_TYPES = [
  { action: 'Validate', label: 'Validate', icon: 'bi-check2-square', help: 'Check required fields and rules; continue only when they pass.' },
  {
    action: 'CallAndCheck',
    label: 'Call & check result',
    icon: 'bi-database-check',
    help: 'Run a stored procedure, check its MsgCode and show its MsgDesc - one step instead of call, check and two messages.',
  },
  { action: 'CallDataSource', label: 'Call data source', icon: 'bi-database', help: 'Run a data source (REST or stored procedure).' },
  { action: 'Refresh', label: 'Refresh data', icon: 'bi-arrow-repeat', help: 'Reload a data source into its components.' },
  { action: 'ShowMessage', label: 'Show message', icon: 'bi-chat-square-text', help: 'A toast or an alert dialog.' },
  { action: 'Confirm', label: 'Confirm', icon: 'bi-question-circle', help: 'Ask OK / Cancel; continue on OK.' },
  { action: 'ResponseCondition', label: 'Check response', icon: 'bi-diagram-2', help: 'Branch on a returned field (e.g. MsgCode) after calling a data source.' },
  { action: 'StopWorkflow', label: 'Stop workflow', icon: 'bi-stop-circle', help: 'Stop without executing any further steps.' },
  { action: 'Condition', label: 'Condition', icon: 'bi-signpost-split', help: 'If / else on a formula.' },
  { action: 'SaveSession', label: 'Save login session', icon: 'bi-shield-lock', help: 'Save a session token returned by an authenticated API.' },
  { action: 'ClearSession', label: 'Log out', icon: 'bi-box-arrow-right', help: 'Remove the saved session token.' },
  { action: 'CallPlugin', label: 'Call plugin', icon: 'bi-plug', help: 'Use a device feature from Data > Plugins, e.g. take a photo or choose one from the gallery.' },
  { action: 'OpenLink', label: 'Open link', icon: 'bi-telephone-outbound', help: 'Call a number, open WhatsApp, SMS, e-mail, a web page or a map on the phone.' },
  { action: 'Navigate', label: 'Navigate', icon: 'bi-box-arrow-up-right', help: 'Open another screen (with parameters) or go back.' },
  { action: 'SetVariable', label: 'Set variable', icon: 'bi-x-diamond', help: 'Store a value in a screen variable or an app variable (shared by all screens).' },
  { action: 'SetProperty', label: 'Set property', icon: 'bi-sliders', help: 'Change a component value or property.' },
  { action: 'OpenModal', label: 'Open modal', icon: 'bi-window-stack', help: 'Show a Modal / Popup.' },
  { action: 'CloseModal', label: 'Close modal', icon: 'bi-window-x', help: 'Hide a Modal / Popup.' },
  { action: 'ClearData', label: 'Clear data', icon: 'bi-eraser-fill', help: 'Clear selected controls, container, or screen, including lists and workflow data.' },
  { action: 'ResetToDefault', label: 'Reset to default', icon: 'bi-arrow-counterclockwise', help: 'Restore component values captured at screen initialization.' },
  { action: 'ResetForm', label: 'Reset form', icon: 'bi-eraser', help: 'Empty the fields of the screen or a container, and clear their messages.' },
  { action: 'CheckLocation', label: 'Check location', icon: 'bi-geo-alt', help: 'Read the GPS position (and check the approved area when a geofence is set); continue only when OK.' },
  { action: 'StartTrip', label: 'Start trip', icon: 'bi-play-circle', help: 'Start tracking a trip: GPS points from now on carry this trip ID (Location & Tracking).' },
  { action: 'StopTrip', label: 'Stop trip', icon: 'bi-stop-circle-fill', help: 'Stop the trip and send the remaining GPS points.' },
  { action: 'CustomScript', label: 'Custom JavaScript', icon: 'bi-code-slash', help: 'Run your own code with the app API.' },
];
export const stepType = (action) => STEP_TYPES.find((t) => t.action === action) || { action, label: action, icon: 'bi-square' };

/** Outgoing edges of a step, with the words the Studio shows. */
export function edgesFor(action) {
  if (['Condition', 'ResponseCondition'].includes(action)) {
    return [
      { key: 'nextTrue', label: 'Yes' },
      { key: 'nextFalse', label: 'No' },
    ];
  }
  const failLabel = { Validate: 'If invalid', Confirm: 'If cancelled', CallAndCheck: 'If not successful', CheckLocation: 'If outside / off' }[action] || 'If it fails';
  return [
    { key: 'next', label: { CallAndCheck: 'If successful', CheckLocation: 'If location OK' }[action] || 'Then' },
    { key: 'onError', label: failLabel },
  ];
}
const EDGE_KEYS = ['next', 'onError', 'nextTrue', 'nextFalse'];

export function findWorkflow(design, workflowId) {
  return (design.workflows || []).find((w) => w.id === workflowId) || null;
}

/** Events that start an action: [{ kind: 'component' | 'screen', id, name, event }]. */
export function workflowUsage(design, workflowId) {
  const uses = [];
  Object.entries(design.screen?.events || {}).forEach(([event, id]) => {
    if (id === workflowId) uses.push({ kind: 'screen', id: null, name: 'Screen', event });
  });
  allNodes(design).forEach(({ node }) =>
    Object.entries(node.events || {}).forEach(([event, id]) => {
      if (id === workflowId) uses.push({ kind: 'component', id: node.id, name: node.name, event });
    }),
  );
  return uses;
}

/** Sensible starting arguments for a new step. */
export function defaultArgs(action, design) {
  const nodes = allNodes(design).map((x) => x.node);
  const firstDs = (design.dataSources || [])[0];
  const modal = nodes.find((n) => n.type === 'Modal');
  switch (action) {
    case 'ShowMessage':
      return { kind: 'toast', message: 'Done.' };
    case 'Confirm':
      return { title: 'Please confirm', message: 'Continue?', okText: 'OK', cancelText: 'Cancel' };
    case 'ResponseCondition':
      return { path: '$.MsgCode', operator: 'equals', value: '0' };
    case 'StopWorkflow':
      return {};
    case 'Condition':
      return { expr: 'true' };
    case 'Validate':
    case 'ResetForm':
    case 'ClearData':
    case 'ResetToDefault':
      return {};
    case 'CallDataSource':
    case 'Refresh':
      return { dataSourceId: firstDs ? firstDs.id : '' };
    case 'CallAndCheck':
      return { dataSourceId: firstDs ? firstDs.id : '', onSuccess: 'toast', onFailure: 'alert' };
    case 'SaveSession':
      return { token: '' };
    case 'ClearSession':
    case 'StopTrip':
      return {};
    case 'OpenLink':
      return { kind: 'call', target: '' };
    case 'CallPlugin':
      return { plugin: 'imagePicker', method: 'takePhoto', inputs: {}, resultVariable: (design.variables || []).find((v) => v.type === 'object')?.id || '' };
    case 'StartTrip':
      return { tripId: '' };
    case 'CheckLocation':
      return { requireInside: true, showMessage: true };
    case 'Navigate':
      return { back: true };
    case 'SetVariable':
      return { variable: (design.variables || [])[0]?.id || '', value: '' };
    case 'SetProperty': {
      const target = nodes.find((n) => n.type !== 'Columns' && n.type !== 'Container' && n.type !== 'Tabs');
      return { component: target ? target.id : '', property: 'value', value: '' };
    }
    case 'OpenModal':
    case 'CloseModal':
      return { modal: modal ? modal.id : '' };
    case 'CustomScript':
      return {
        code: "// `app` reads and changes the screen, e.g.\n// const title = await app.get('orderTitle');\n// await app.set('orderTitle', title.trim());\n",
      };
    default:
      return {};
  }
}

const withWorkflow = (design, workflowId, fn) => {
  const next = clone(design);
  const wf = findWorkflow(next, workflowId);
  if (!wf) throw new Error(`Action ${workflowId} not found.`);
  fn(wf, next);
  return next;
};

/** Adds an empty action. Returns { design, workflowId }. */
export function createWorkflow(design, name) {
  const id = randomId('wf_', allWorkflowIds(design));
  const taken = new Set((design.workflows || []).map((w) => w.name));
  let unique = name || 'New action';
  for (let n = 2; taken.has(unique); n += 1) unique = `${name || 'New action'} ${n}`;
  return { design: { ...clone(design), workflows: [...(design.workflows || []), { id, name: unique, start: null, nodes: [] }] }, workflowId: id };
}

export const renameWorkflow = (design, workflowId, name) =>
  withWorkflow(design, workflowId, (wf) => {
    wf.name = name;
  });

/** Deletes an action and clears the events that started it. */
export function deleteWorkflow(design, workflowId) {
  const next = clone(design);
  next.workflows = (next.workflows || []).filter((w) => w.id !== workflowId);
  if (next.screen?.events)
    Object.keys(next.screen.events).forEach((k) => {
      if (next.screen.events[k] === workflowId) next.screen.events[k] = null;
    });
  allNodes(next).forEach(({ node }) => {
    if (!node.events) return;
    Object.keys(node.events).forEach((k) => {
      if (node.events[k] === workflowId) delete node.events[k];
    });
    if (!Object.keys(node.events).length) delete node.events;
  });
  return next;
}

/**
 * Adds a step. With `afterId`, it is inserted on that step's `edge` (the old target follows the new step);
 * the first step of an empty action becomes its start. Returns { design, nodeId }.
 */
export function addStep(design, workflowId, action, afterId = null, edge = 'next') {
  const nodeId = randomId('act_', allStepIds(design));
  const next = withWorkflow(design, workflowId, (wf, d) => {
    const node = { id: nodeId, action, args: defaultArgs(action, d) };
    const after = afterId ? wf.nodes.find((n) => n.id === afterId) : null;
    if (after) {
      const old = after[edge];
      after[edge] = nodeId;
      if (old) node[['Condition', 'ResponseCondition'].includes(action) ? 'nextTrue' : 'next'] = old;
    } else if (!wf.start || !wf.nodes.some((n) => n.id === wf.start)) {
      wf.start = nodeId;
    }
    wf.nodes.push(node);
  });
  return { design: next, nodeId };
}

/**
 * "Call SP with standard handling": inserts the usual chain for a stored procedure that answers with
 * MsgCode / MsgDesc, at the same place addStep would put one step. Returns { design, nodeId } (first step).
 *
 *   [Validate] -> Call data source -> Check response MsgCode = successCode
 *      Yes: [toast MsgDesc] -> [Reset form] -> [Navigate] -> (what followed before)
 *      No : alert MsgDesc (the action ends there)
 *      call fails: alert "Cannot reach the server" + error message (ends)
 *      [Validate fails: toast "Please correct the highlighted fields."]
 *
 * options: { dataSourceId, validate (bool), container (id|null), successCode ('0'), showSuccess (bool),
 *            resetForm (bool), navigateTo (routeName|null), failTitle, errorTitle }
 */
export function insertSpCallTemplate(design, workflowId, afterId, edge, options) {
  const o = { validate: true, container: null, successCode: '0', showSuccess: true, resetForm: false, navigateTo: null, ...options };
  if (!o.dataSourceId) throw new Error('Choose the data source to call.');
  const taken = allStepIds(design);
  const id = () => {
    const v = randomId('act_', taken);
    taken.add(v);
    return v;
  };
  const MSG_CODE = '$.resultSets[0].rows[0].MsgCode';
  const MSG_DESC = { type: 'response', path: '$.resultSets[0].rows[0].MsgDesc' };
  let firstId = null;
  const next = withWorkflow(design, workflowId, (wf) => {
    const after = afterId ? wf.nodes.find((n) => n.id === afterId) : null;
    const old = after ? after[edge] : null;
    const hadStart = Boolean(wf.start && wf.nodes.some((n) => n.id === wf.start));
    const add = (node) => {
      wf.nodes.push(node);
      return node;
    };
    // Success path, built backwards so each step points at the next one.
    let successHead = old || undefined;
    const prepend = (node) => {
      if (successHead) node.next = successHead;
      add(node);
      successHead = node.id;
    };
    if (o.navigateTo) prepend({ id: id(), action: 'Navigate', args: { routeName: o.navigateTo, mode: 'push' } });
    if (o.resetForm) prepend({ id: id(), action: 'ResetForm', args: o.container ? { container: o.container } : {} });
    if (o.showSuccess && !o.checkStep) prepend({ id: id(), action: 'ShowMessage', args: { kind: 'toast', message: { ...MSG_DESC } } });

    let call;
    if (o.checkStep) {
      // One "Call & check result" step: call, MsgCode check and both messages (same runtime as Preview and the app).
      call = add({
        id: id(),
        action: 'CallAndCheck',
        args: {
          dataSourceId: o.dataSourceId,
          onSuccess: o.showSuccess ? 'toast' : 'none',
          onFailure: 'alert',
          ...(String(o.successCode ?? '0') !== '0' ? { successValue: String(o.successCode) } : {}),
          ...(o.failTitle ? { failureTitle: o.failTitle } : {}),
        },
        ...(successHead ? { next: successHead } : {}),
      });
    } else {
      // A branch that ends ends the action, so no Stop steps are needed.
      const fail = add({
        id: id(),
        action: 'ShowMessage',
        args: { kind: 'alert', title: o.failTitle || 'Could not complete', message: { ...MSG_DESC } },
      });
      const check = add({
        id: id(),
        action: 'ResponseCondition',
        args: { path: MSG_CODE, operator: 'equals', value: String(o.successCode ?? '0') || '0' },
        nextFalse: fail.id,
        ...(successHead ? { nextTrue: successHead } : {}),
      });
      const error = add({
        id: id(),
        action: 'ShowMessage',
        args: { kind: 'alert', title: o.errorTitle || 'Cannot reach the server', message: { type: 'formula', expr: 'error.message' } },
      });
      call = add({ id: id(), action: 'CallDataSource', args: { dataSourceId: o.dataSourceId }, next: check.id, onError: error.id });
    }
    let head = call;
    if (o.validate) {
      const invalid = add({ id: id(), action: 'ShowMessage', args: { kind: 'toast', message: 'Please correct the highlighted fields.' } });
      head = add({ id: id(), action: 'Validate', args: o.container ? { container: o.container } : {}, next: call.id, onError: invalid.id });
    }
    firstId = head.id;
    if (after) after[edge] = head.id;
    else if (!hadStart) wf.start = head.id;
  });
  return { design: next, nodeId: firstId };
}

/**
 * Pastes a copied step ({ action, args }) the same way addStep inserts a new one: after `afterId` on `edge`
 * (the old target follows the pasted step), or as the first step of an empty action. Edges are not copied.
 * Returns { design, nodeId }.
 */
export function insertStepCopy(design, workflowId, copied, afterId = null, edge = 'next') {
  if (!copied || !STEP_TYPES.some((t) => t.action === copied.action)) throw new Error('Nothing to paste.');
  const r = addStep(design, workflowId, copied.action, afterId, edge);
  const next = withWorkflow(r.design, workflowId, (wf) => {
    const node = wf.nodes.find((n) => n.id === r.nodeId);
    node.args = clone(copied.args || {});
  });
  return { design: next, nodeId: r.nodeId };
}

/** Ids (components, data sources, variables, modals) a step's settings refer to that this screen does not have. */
export function missingReferences(design, args) {
  const have = new Set([
    ...allNodes(design).map((x) => x.node.id),
    ...(design.dataSources || []).map((d) => d.id),
    ...(design.variables || []).map((v) => v.id),
  ]);
  const found = new Set();
  const visit = (v) => {
    if (typeof v === 'string' && /^(cmp|bnd|var)_[A-Za-z0-9]+$/.test(v) && !have.has(v)) found.add(v);
    else if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object') Object.values(v).forEach(visit);
  };
  visit(args);
  return [...found];
}

/** Points `fromId`'s edge at `toId` (null clears it). fromId "start" sets the action's first step. */
export function connect(design, workflowId, fromId, edge, toId) {
  return withWorkflow(design, workflowId, (wf) => {
    if (fromId === 'start') {
      wf.start = toId;
      return;
    }
    const node = wf.nodes.find((n) => n.id === fromId);
    if (!node) return;
    if (toId) node[edge] = toId;
    else delete node[edge];
  });
}

/** Would connecting fromId -> toId create a loop (loops are not allowed in the POC, FR-WF-004)? */
export function wouldCycle(wf, fromId, toId) {
  if (!toId || fromId === 'start') return false;
  if (fromId === toId) return true;
  const byId = new Map(wf.nodes.map((n) => [n.id, n]));
  const seen = new Set();
  const stack = [toId];
  while (stack.length) {
    const id = stack.pop();
    if (id === fromId) return true;
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    EDGE_KEYS.forEach((k) => byId.get(id)[k] && stack.push(byId.get(id)[k]));
  }
  return false;
}

/** Removes a step; whatever pointed at it now points at its "next" step (or nothing). */
export function removeStep(design, workflowId, nodeId) {
  return withWorkflow(design, workflowId, (wf) => {
    const node = wf.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const follow = node.next || node.nextTrue || null;
    wf.nodes = wf.nodes.filter((n) => n.id !== nodeId);
    wf.nodes.forEach((n) =>
      EDGE_KEYS.forEach((k) => {
        if (n[k] === nodeId) {
          if (follow && follow !== n.id) n[k] = follow;
          else delete n[k];
        }
      }),
    );
    if (wf.start === nodeId) wf.start = follow || (wf.nodes[0] ? wf.nodes[0].id : null);
  });
}

/** Replaces a step's arguments (and, when the action changes, drops edges it cannot have). */
export function updateStep(design, workflowId, nodeId, patch) {
  return withWorkflow(design, workflowId, (wf) => {
    const node = wf.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    Object.assign(node, clone(patch));
    const allowed = edgesFor(node.action).map((e) => e.key);
    EDGE_KEYS.forEach((k) => {
      if (!allowed.includes(k)) delete node[k];
    });
  });
}

/** Points an event at an action (null clears it). */
export function bindEvent(design, componentId, event, workflowId) {
  const next = clone(design);
  if (componentId === null) {
    next.screen = { ...next.screen, events: { ...(next.screen.events || {}), [event]: workflowId || null } };
    return next;
  }
  const hit = allNodes(next).find((x) => x.node.id === componentId);
  if (!hit) return next;
  const events = { ...(hit.node.events || {}) };
  if (workflowId) events[event] = workflowId;
  else delete events[event];
  if (Object.keys(events).length) hit.node.events = events;
  else delete hit.node.events;
  return next;
}

/**
 * Automatic layout (no positions are stored in the design): steps flow downwards from the start;
 * "If it fails" / "No" branches open a column to the right. Steps not reachable from the start are
 * placed in a separate column so they can be connected.
 */
export function layoutWorkflow(wf, { dx = 280, dy = 132 } = {}) {
  const byId = new Map((wf.nodes || []).map((n) => [n.id, n]));
  const depth = new Map();
  const column = new Map();
  let nextColumn = 1;
  // depth = longest distance from the start, so joined branches line up below both parents
  const order = [];
  const visit = (id, d, col, trail) => {
    if (!byId.has(id) || trail.has(id)) return;
    if (!depth.has(id) || depth.get(id) < d) depth.set(id, d);
    if (!column.has(id)) {
      column.set(id, col);
      order.push(id);
    }
    const n = byId.get(id);
    const t = new Set(trail).add(id);
    const main = ['Condition', 'ResponseCondition'].includes(n.action) ? n.nextTrue : n.next;
    const side = ['Condition', 'ResponseCondition'].includes(n.action) ? n.nextFalse : n.onError;
    if (main) visit(main, d + 1, column.get(id), t);
    if (side) visit(side, d + 1, column.has(side) ? column.get(side) : nextColumn++, t);
  };
  if (wf.start) visit(wf.start, 1, 0, new Set());
  const unreachable = (wf.nodes || []).filter((n) => !column.has(n.id)).map((n) => n.id);
  const positions = { start: { x: 0, y: 0 } };
  order.forEach((id) => {
    positions[id] = { x: column.get(id) * dx, y: depth.get(id) * dy };
  });
  const loose = Math.max(nextColumn, 1) + 0.6;
  unreachable.forEach((id, i) => {
    positions[id] = { x: loose * dx, y: (i + 1) * dy };
  });
  return { positions, unreachable };
}

const short = (text, max = 48) => {
  const s = String(text ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

/** Text for a Design JSON value in step summaries. */
export function describeValue(value, design) {
  if (value === null || value === undefined || value === '') return 'empty';
  if (typeof value !== 'object') return `"${short(value, 36)}"`;
  const nameOf = (id) => allNodes(design).find((x) => x.node.id === id)?.node.name || id;
  switch (value.type) {
    case 'component':
      return `${nameOf(value.id)}.${value.property}`;
    case 'variable':
      return `${String(value.id).startsWith('app_') ? 'app.' : 'vars.'}${String(value.id).replace(/^(var|app)_/, '')}`;
    case 'screenParam':
      return `params.${value.name}`;
    case 'eventArg':
      return `event.${value.path}`;
    case 'formula':
      return `= ${short(value.expr, 40)}`;
    default:
      return JSON.stringify(value);
  }
}

/** One-line description of a step for the canvas. */
export function stepSummary(node, design) {
  const a = node.args || {};
  const nameOf = (id) => allNodes(design).find((x) => x.node.id === id)?.node.name || (id ? `missing ${id}` : 'not chosen');
  const ds = (id) => {
    const d = (design.dataSources || []).find((x) => x.id === id);
    if (!d) return id ? `missing ${id}` : 'not chosen';
    return d.kind === 'gateway' ? d.operationId || 'operation not chosen' : `${d.method} ${d.path}`;
  };
  switch (node.action) {
    case 'Validate':
      return a.container ? `Fields in ${nameOf(a.container)}` : 'Whole screen';
    case 'ClearData':
    case 'ResetToDefault':
      return a.scope === 'selected' ? `Selected controls (${(a.targets || []).length})` : a.scope === 'container' ? `Inside ${nameOf(a.container)}` : 'Whole screen';
    case 'ResetForm':
      return a.container ? `Empty fields in ${nameOf(a.container)}` : 'Empty all fields on the screen';
    case 'CallDataSource':
    case 'Refresh':
      return ds(a.dataSourceId);
    case 'CallAndCheck': {
      const field = (p, std) => String(p || std).replace(/^\$\.resultSets\[0\]\.rows\[0\]\./, '');
      return `${ds(a.dataSourceId)} · ${field(a.codePath, '$.resultSets[0].rows[0].MsgCode')} = ${a.successValue ?? '0'}`;
    }
    case 'ShowMessage':
      return `${a.kind === 'alert' ? 'Alert' : 'Toast'}: ${describeValue(a.message, design)}`;
    case 'Confirm':
      return describeValue(a.message, design);
    case 'ResponseCondition':
      return `${a.path || '$.MsgCode'} ${a.operator || 'equals'} ${a.value ?? ''}`;
    case 'StopWorkflow':
      return 'Stop further actions';
    case 'Condition':
      return short(a.expr || '', 56) || 'no formula';
    case 'SaveSession':
      return a.userCode ? `Save secure session token + user ${describeValue(a.userCode, design)}` : 'Save secure session token';
    case 'StartTrip':
      return a.tripId ? `Trip ID ${describeValue(a.tripId, design)}` : 'Trip ID generated on the phone';
    case 'StopTrip':
      return 'Stop trip, send remaining points';
    case 'CheckLocation': {
      const saved = ['latitudeVariable', 'longitudeVariable', 'siteVariable'].filter((k) => a[k]).length;
      return `${a.requireInside === false ? 'Read GPS position' : 'GPS position inside approved area'}${saved ? ` · saves ${saved} value${saved === 1 ? '' : 's'}` : ''}`;
    }
    case 'ClearSession':
      return 'Clear secure session token';
    case 'CallPlugin':
      return `${methodLabel(a.plugin, a.method)}${a.resultVariable ? ` → vars.${String(a.resultVariable).replace(/^var_/, '')}` : ''}`;
    case 'OpenLink':
      return `${LINK_LABELS[a.kind] || 'Open link'}: ${describeValue(a.target, design) || 'not set'}`;
    case 'Navigate':
      return a.back
        ? 'Back'
        : `To ${a.routeName || 'screen not chosen'}${a.params && Object.keys(a.params).length ? ` (${Object.keys(a.params).join(', ')})` : ''}`;
    case 'SetVariable':
      return `${String(a.variable || '').startsWith('app_') ? 'app.' : 'vars.'}${String(a.variable || '?').replace(/^(var|app)_/, '')} = ${describeValue(a.value, design)}`;
    case 'SetProperty':
      return `${nameOf(a.component)}.${a.property || '?'} = ${describeValue(a.value, design)}`;
    case 'OpenModal':
    case 'CloseModal':
      return nameOf(a.modal);
    case 'CustomScript': {
      const lines = String(a.code || '')
        .split('\n')
        .filter((l) => l.trim() && !l.trim().startsWith('//')).length;
      return `${lines} line${lines === 1 ? '' : 's'} of code`;
    }
    default:
      return '';
  }
}

/** Names formulas may use on this screen. */
export function formulaNames(design) {
  return {
    components: new Set(allNodes(design).map((x) => x.node.name)),
    variables: new Set((design.variables || []).map((v) => String(v.id).replace(/^var_/, ''))),
    params: new Set((design.screen?.parameters || []).map((p) => p.name)),
    // App variables of the project (Increment 81); undefined until loaded, then any app.<name> is checked.
    appVariables: appVariableNames(),
  };
}

/** Problems with a formula on this screen ([] when fine) - the same check the server runs on save. */
export const formulaProblems = (text, design) => checkFormula(text, formulaNames(design));

/** New variable id from a camelCase name. */
export function createVariable(design, name, type = 'string', value = null) {
  const id = `var_${name}`;
  if ((design.variables || []).some((v) => v.id === id)) throw new Error(`A variable named "${name}" already exists.`);
  return { ...clone(design), variables: [...(design.variables || []), { id, type, default: value }] };
}
