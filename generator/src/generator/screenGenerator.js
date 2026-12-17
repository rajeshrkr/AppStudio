'use strict';

/**
 * Emits the files for one screen (Increment 94: one UI file and one logic file, side by side):
 *   app/<route>.jsx               route: one line (Expo Router needs a file in app/), points to the screen
 *   screens/<route>.jsx           the UI: components, read by their Studio name (c.seatPicker.value)
 *   screens/<route>.logic.js      what it does: 1. settings  2. state  3. data calls  4. actions
 * Repeated code lives once in services/ (useScreen, screenStore, dataLoader, steps, trace) and components/.
 *
 * Actions (Design JSON "workflows") become named functions with numbered steps and a comment in words above each
 * step. Each step runs through services/actions.js - the same code the Studio preview runs - and the branching
 * between steps is plain if/else. Development / Testing builds write every step and data call to the console.
 */
const { COMPONENT_TYPES, WORKFLOW_ACTIONS } = require('../validation/componentRegistry');
const { GenerationError, lit, q, toPascal, toCamel, safeIdent, jsxAttr } = require('./codeUtils');
const { compileExpr, isExpr } = require('./expressionCompiler');
const { loadTemplateModule } = require('../shared/templateModule');
const { withComponentNames } = require('./componentNames');
const { customizationFor } = loadTemplateModule('shared/componentCustomization.js');

/**
 * The prop that carries a component event: the built-in mapping (EVENT_PROPS), or an event added to the component in
 * the library (its customization), which the component's code raises under its own name (onLongPress). Else null.
 */
function eventPropOf(entry, c, ev) {
  if (EVENT_PROPS[c.type] && ev in EVENT_PROPS[c.type]) return EVENT_PROPS[c.type][ev];
  return isAddedEvent(entry, c, ev) ? ev : null;
}
const isAddedEvent = (entry, c, ev) => {
  const custom = customizationFor(entry && entry.customizations, c);
  return Boolean(custom && Array.isArray(custom.events) && custom.events.some((e) => e.key === ev));
};
/** The generator can emit this event (some built-in ones, e.g. onChange of inputs, are wired without a mapped prop). */
const eventSupported = (entry, c, ev) => Boolean(EVENT_PROPS[c.type] && ev in EVENT_PROPS[c.type]) || isAddedEvent(entry, c, ev);

const { fieldRules, clearableComponents } = loadTemplateModule('validation.js');
const { EMPTY_GRID_EDITS } = loadTemplateModule('gridState.js');
const { resolveBackground } = loadTemplateModule('screenBackground.js');
const { methodLabel } = loadTemplateModule('shared/pluginCatalog.js');

const {
  EVENT_PROPS,
  RN_COMPONENT,
  DESIGN_ONLY_PROPS,
  VALUE_INPUTS,
  screenStateModel,
  initialScreenState,
  cascadeChildren,
  todayPickers: todayPickersOf,
  screenLoadSources,
} = loadTemplateModule('shared/screenRules.js');
const rnName = (type) => RN_COMPONENT[type] || type;

/** Data call name: last two words of the procedure (Show_Get_sp -> showGet) or method + path (GET /orders -> getOrders). */
function readableDataName(d) {
  const words = (text) => String(text).split(/[^A-Za-z0-9]+/).filter(Boolean);
  let parts;
  if (d.kind === 'gateway') {
    const key = String(d.operationId || '');
    const projectProcedure = /^\d+:/.test(key); // "2:dbo.Show_Get_sp"; a registered operation is e.g. "orders.list"
    const name = projectProcedure ? key.split('.').pop().replace(/_?sp$/i, '') : key;
    parts = words(name);
    if (projectProcedure) parts = parts.slice(-2);
  } else {
    parts = [String(d.method || 'get').toLowerCase(), ...words(String(d.path || '').replace(/\{[^}]*\}/g, ''))];
  }
  const name = toCamel(parts.join('-'));
  return name && /^[A-Za-z]/.test(name) ? name : `load${toPascal(d.id.replace(/^bnd_/, ''))}`;
}

function buildScreenModel(entry) {
  const { design } = entry;
  const routeName = design.screen.routeName;
  const pascal = toPascal(routeName);
  const camel = toCamel(routeName);
  const model = {
    entry,
    design,
    routeName,
    title: design.screen.title,
    pascal,
    camel,
    storeHook: `use${pascal}Store`,
    files: {
      route: `app/${routeName}.jsx`,
      screen: `screens/${routeName}.jsx`,
      logic: `screens/${routeName}.logic.js`,
    },
    components: [],
    componentById: new Map(),
    state: new Map(),
    handlerNames: new Map(),
    dataSourceFns: new Map(),
    dataSourceByTarget: new Map(),
  };
  const ptrBase = `/screens/${entry.screenId}`;

  // Support check in document order (same pointers as before), then the shared state model.
  const check = (list, ptr) =>
    (list || []).forEach((c, i) => {
      const cptr = `${ptr}/${i}`;
      const def = COMPONENT_TYPES[c.type];
      if (!def.generated) {
        throw new GenerationError(`Component type ${c.type} is not supported by this generator version.`, [
          { field: `${ptrBase}${cptr}/type`, message: plannedReason(def) },
        ]);
      }
      Object.keys(c.events || {}).forEach((ev) => {
        if (c.events[ev] && !eventSupported(entry, c, ev)) {
          throw new GenerationError(`Event ${c.type}.${ev} is not supported by this generator version.`, [
            { field: `${ptrBase}${cptr}/events/${ev}`, message: `${c.type}.${ev} generation is planned for Phase 5.` },
          ]);
        }
      });
      if (c.children) check(c.children, `${cptr}/children`);
      if (c.slots)
        Object.keys(c.slots)
          .sort()
          .forEach((slot) => check(c.slots[slot], `${cptr}/slots/${slot}`));
    });
  check(design.components, '/components');

  const sm = screenStateModel(design, EMPTY_GRID_EDITS);
  model.components = sm.components;
  model.componentById = sm.componentById;
  model.state = sm.state;
  model.dataSourceByTarget = sm.dataSourceByTarget;
  model.initialState = initialScreenState(sm);
  // Readable data call names from the procedure / endpoint: Show_Get_sp -> showGet, GET /work-orders -> getWorkOrders.
  // Names the logic file already uses for its own exports.
  const usedDataNames = new Set(['DATA_SOURCES', 'DATA_SOURCE_IDS', 'NAMES', 'SCREEN', 'store', 'openScreen', 'showScreen', 'step']);
  (design.dataSources || []).forEach((d) => {
    let name = safeIdent(readableDataName(d));
    if (usedDataNames.has(name)) name = safeIdent(`${name}${toPascal(d.id.replace(/^bnd_/, ''))}`);
    usedDataNames.add(name);
    model.dataSourceFns.set(d.id, name);
  });

  const usedHandlerNames = new Set([...usedDataNames, ...model.dataSourceFns.values()]); // one file: no clashes with data calls
  (design.workflows || []).forEach((w, i) => {
    let name = safeIdent(`on${toPascal(w.name)}`);
    if (usedHandlerNames.has(name)) name = `${name}${toPascal(w.id.replace(/^wf_/, ''))}`;
    usedHandlerNames.add(name);
    model.handlerNames.set(w.id, name);
    (w.nodes || []).forEach((n, j) => {
      if (!WORKFLOW_ACTIONS[n.action] || !WORKFLOW_ACTIONS[n.action].generated) {
        throw new GenerationError(`Action step ${n.action} is not supported by this generator version.`, [
          { field: `${ptrBase}/workflows/${i}/nodes/${j}/action`, message: `${n.action} is not supported.` },
        ]);
      }
    });
  });

  model.paramSpec = Object.fromEntries((design.screen.parameters || []).map((p) => [p.name, p.type]));
  model.paramDefinitions = design.screen.parameters || [];
  model.names = sm.names;
  model.fieldRules = fieldRules(design);
  model.clearables = clearableComponents(design);
  model.editableGrids = sm.editableGrids;
  return model;
}

function sortDeep(v) {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object')
    return Object.keys(v)
      .sort()
      .reduce((a, k) => {
        a[k] = sortDeep(v[k]);
        return a;
      }, {});
  return v;
}

/** Indents user code by `spaces`, keeping empty lines empty. */
const indentCode = (code, spaces) =>
  String(code)
    .replace(/\r\n/g, '\n')
    .replace(/\s+$/, '')
    .split('\n')
    .map((l) => (l.trim() ? ' '.repeat(spaces) + l : ''))
    .join('\n');

// ---------------------------------------------------------------- readable code helpers
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** Object key as written in code: seatPicker / "Show ID". */
const key = (k) => (IDENT.test(k) ? k : q(k));
/** Property access: .value / ["my value"] */
const dot = (p) => (IDENT.test(p) ? `.${p}` : `[${q(p)}]`);
const optDot = (p) => (IDENT.test(p) ? `?.${p}` : `?.[${q(p)}]`);

/** Component name of a design id (falls back to the id). */
const nameOfId = (model, id) => {
  const c = model.componentById.get(id);
  return (c && c.name) || id;
};
const labelOfType = (type) => (COMPONENT_TYPES[type] && COMPONENT_TYPES[type].label) || type;
const procedureOf = (d) => (d.kind === 'gateway' ? String(d.operationId).replace(/^\d+:/, '').split('.').pop() : `${d.method} ${d.path}`);

/** A value expression in words, for comments: seatPicker.value, screen parameter showId, = formula. */
function describeValue(model, v) {
  if (v === null || v === undefined || v === '') return 'empty';
  if (typeof v !== 'object' || Array.isArray(v)) return JSON.stringify(v);
  switch (v.type) {
    case 'component':
      return `${nameOfId(model, v.id)}.${v.property}`;
    case 'variable': {
      if (String(v.id).startsWith('app_')) return `app.${String(v.id).slice(4)}`;
      const def = (model.design.variables || []).find((x) => x.id === v.id);
      return (def && def.name) || String(v.id).replace(/^var_/, '');
    }
    case 'screenParam':
      return `screen parameter ${v.name}`;
    case 'eventArg':
      return `event ${v.path}`;
    case 'response':
      return `response ${v.path || '$'}`;
    case 'formula':
      return `= ${v.expr}`;
    default:
      return v.type;
  }
}

/** Design ids inside step settings -> names: "cmp_stmap001" -> "seatPicker", dataSourceId -> "showSeats". */
function toNames(model, value, keyName) {
  if (Array.isArray(value)) return value.map((x) => toNames(model, x));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toNames(model, v, k)]));
  if (typeof value !== 'string') return value;
  if (keyName === 'dataSourceId' && model.dataSourceFns.has(value)) return model.dataSourceFns.get(value);
  const [base, ...rest] = value.split('#');
  if (model.componentById.has(base)) return [nameOfId(model, base), ...rest].join('#');
  return value;
}

/** One action step in words (the comment above the step). */
function describeStep(model, n) {
  const a = n.args || {};
  const data = (id) => `${model.dataSourceFns.get(id) || id}()`;
  const comp = (id) => (id ? nameOfId(model, String(id).split('#')[0]) : 'the screen');
  const quote = (v) => (v && typeof v === 'object' ? describeValue(model, v) : `"${v ?? ''}"`);
  switch (n.action) {
    case 'Validate':
      return a.container ? `Check the fields inside ${comp(a.container)}` : 'Check the fields (their rules in FIELD_RULES)';
    case 'CallAndCheck':
      return `Call ${data(a.dataSourceId)} and check its result code (${a.codePath || '$.MsgCode'} = ${a.successValue ?? '0'})${a.failureTitle ? `; if not: "${a.failureTitle}"` : ''}`;
    case 'CallDataSource':
    case 'Refresh':
      return `${n.action === 'Refresh' ? 'Reload' : 'Call'} ${data(a.dataSourceId)}`;
    case 'Navigate':
      if (a.back) return 'Go back to the previous screen';
      return `Go to screen "${a.routeName}"${a.mode && a.mode !== 'push' ? ` (${a.mode})` : ''}${Object.keys(a.params || {}).length ? ` with ${Object.keys(a.params).map((k) => `${k} = ${describeValue(model, a.params[k])}`).join(', ')}` : ''}`;
    case 'ShowMessage':
      return `Show ${a.kind === 'alert' ? 'an alert' : 'a toast'}: ${quote(a.message)}`;
    case 'Confirm':
      return `Ask ${quote(a.message)}; "${a.cancelText || 'Cancel'}" stops here`;
    case 'SetVariable':
      return `Set ${describeValue(model, { type: 'variable', id: a.variable })} = ${describeValue(model, a.value)}`;
    case 'SetProperty':
      return `Set ${comp(a.component)}.${a.property} = ${describeValue(model, a.value)}`;
    case 'Condition':
      return `If ${a.expr || 'the condition'}`;
    case 'ResponseCondition':
      return `If the response ${a.path || '$.MsgCode'} ${a.operator || 'equals'} ${a.value ?? '0'}`;
    case 'StopWorkflow':
      return 'Stop here';
    case 'OpenModal':
      return `Open ${comp(a.modal)}`;
    case 'CloseModal':
      return `Close ${comp(a.modal)}`;
    case 'ResetForm':
      return `Empty the fields of ${comp(a.container)}`;
    case 'ClearData':
      return 'Clear data from components';
    case 'ResetToDefault':
      return 'Put components back to their first values';
    case 'SaveSession':
      return 'Save the sign-in session';
    case 'ClearSession':
      return 'Sign out (end the session)';
    case 'CallPlugin':
      return methodLabel(a.plugin, a.method);
    case 'OpenLink':
      return `Open ${({ call: 'the phone dialer', whatsapp: 'WhatsApp', sms: 'SMS', email: 'the mail app', web: 'a web page', map: 'the map', upi: 'a UPI payment' })[a.kind] || 'a link'}`;
    case 'StartTrip':
      return 'Start trip tracking';
    case 'StopTrip':
      return 'Stop trip tracking';
    case 'CheckLocation':
      return `Check the location${a.requireInside === false ? '' : ' (must be inside an approved site)'}`;
    case 'CustomScript':
      return 'Run custom JavaScript';
    default:
      return n.action;
  }
}

/** "proceedButton is pressed", "the screen opens" - what starts each action. */
const EVENT_WORDS = {
  onPress: 'is pressed',
  onLongPress: 'is long-pressed',
  onChange: 'changes',
  onSubmit: 'is submitted',
  onRowSelect: 'row is selected',
  onRowPress: 'row is pressed',
  onSelect: 'is selected',
  onComplete: 'is completed',
  onClose: 'is closed',
  onTabChange: 'tab changes',
  onStepChange: 'step changes',
  onFinish: 'is finished',
  onScan: 'reads a code',
  onTick: 'updates',
  onRefresh: 'is refreshed',
};
function triggersOf(model) {
  const map = new Map();
  const add = (wfId, text) => {
    if (!wfId) return;
    if (!map.has(wfId)) map.set(wfId, []);
    map.get(wfId).push(text);
  };
  model.components.forEach((c) =>
    Object.entries(c.events || {}).forEach(([ev, wfId]) => add(wfId, `${c.name} ${EVENT_WORDS[ev] || ev.replace(/^on/, '').replace(/[A-Z]/g, (m) => ` ${m.toLowerCase()}`).trim()}`)),
  );
  const se = model.design.screen.events || {};
  add(se.onLoad, 'the screen opens');
  add(se.onFocus, 'the screen comes into view');
  return map;
}

// ---------------------------------------------------------------- logic file
function logicFile(model) {
  const sections = [];
  const imports = new Map(); // module -> Set(names)
  const use = (mod, ...names) => {
    if (!imports.has(mod)) imports.set(mod, new Set());
    names.forEach((n) => imports.get(mod).add(n));
  };
  use('../services/screenStore', 'createScreenStore');
  const route = model.routeName;
  const comp = (id) => nameOfId(model, id);

  // ---- 1. Settings
  const usesClear = (model.design.workflows || []).some((w) => (w.nodes || []).some((n) => n.action === 'ClearData' || n.action === 'ResetToDefault'));
  const nameLines = Object.entries(model.names)
    .sort(([x], [y]) => x.localeCompare(y))
    .map(([name, id]) => `  ${/^(password|pwd|passwd)$/i.test(name) ? q(name) : key(name)}: ${q(id)}, // ${labelOfType(model.componentById.get(id)?.type)}${model.studioIds && model.studioIds.has(name) ? ` (Studio id ${model.studioIds.get(name)})` : ''}`); // quoted: see secret check note in data calls
  const params = model.paramDefinitions;
  const paramText = params.length ? params.map((p) => `${p.name} (${p.type}${p.required ? ', required' : ''})`).join(', ') : 'none';
  const ruleLine = (r) => {
    const rules = Object.entries(r.rules || {})
      .map(([k, v]) => (v === true ? k : `${k} ${JSON.stringify(v)}`))
      .join(', ');
    return `  ${lit(r)}, // ${r.name}${rules ? ` - ${rules}` : ''}`;
  };
  sections.push(`// ── 1. Settings ─────────────────────────────────────────────────────────────────────────────

/** Name used in the debug trace: [${route}] ... */
export const SCREEN = ${q(route)};

/** Components of this screen, by the name given in the Studio. State, rules and steps use these names. */
export const NAMES = {
${nameLines.join('\n')}
};

/** Screen parameters: ${paramText}. */
export const PARAM_SPEC = ${lit(model.paramSpec)};
export const PARAM_DEFINITIONS = ${lit(model.paramDefinitions)};

/** What the Validate step checks, one line per field. */
export const FIELD_RULES = [${model.fieldRules.length ? `\n${model.fieldRules.map(ruleLine).join('\n')}\n` : ''}];

${usesClear ? `\n\n/** What the Clear data / Reset to default steps put back. */\nexport const CLEARABLES = [\n${model.clearables.map((x) => `  ${lit(x)},${x.id && model.componentById.has(x.id) ? ` // ${comp(x.id)}` : ''}`).join('\n')}\n];` : ''}`);

  // ---- 2. State
  const initial = sortDeep(model.initialState);
  const compLines = Object.keys(initial.components || {}).map((id) => `    ${key(id)}: ${lit(initial.components[id])}, // ${labelOfType(model.componentById.get(id)?.type)}`);
  const varLines = Object.keys(initial.variables || {}).map((id) => {
    const def = (model.design.variables || []).find((v) => v.id === id);
    return `    ${key(id)}: ${lit(initial.variables[id])},${def && def.name ? ` // ${def.name}` : ''}`;
  });
  sections.push(`// ── 2. State ────────────────────────────────────────────────────────────────────────────────

/** What each component shows when the screen opens, by component name. */
export const store = createScreenStore(NAMES, () => ({
  components: {${compLines.length ? `\n${compLines.join('\n')}\n  ` : ''}},
  variables: {${varLines.length ? `\n${varLines.join('\n')}\n  ` : ''}},
}));`);

  // ---- 3. Data calls
  const sources = model.design.dataSources || [];
  if (sources.length) {
    use('../services/dataLoader', 'loadData');
    const timeoutMs = Math.max(1000, Math.min(120000, (Number(model.design.screen?.loaderConfig?.timeoutSeconds) || 35) * 1000));
    const scope = { state: 'st', params: 'ctx.params', event: 'ctx.event', kind: 'action', readable: true, component: (id, p) => `c.${comp(id)}${optDot(p)}` };
    const uses = new Set();
    const fns = sources.map((d, i) => {
      const where = `/screens/${model.entry.screenId}/dataSources/${i}`;
      const fnName = model.dataSourceFns.get(d.id);
      const resetGrids = [...new Set((d.outputs || []).filter((o) => o.target.property === 'rows' && model.editableGrids.has(o.target.component)).map((o) => comp(o.target.component)))];
      const sendsText = (d.inputs || []).map((inp) => `${inp.param.replace(/^@/, '')} ← ${describeValue(model, inp.from)}`);
      const fillsText = (d.outputs || []).map((o) => {
        const from = d.kind === 'gateway' ? `result set ${(o.resultSet || 0) + 1}${o.jsonColumn ? `, JSON column ${o.jsonColumn}` : ''}${o.path && o.path !== '$' ? `, ${o.path}` : ', all rows'}` : o.path || '$';
        return `${comp(o.target.component)}.${o.target.property} ← ${from}`;
      });
      let call;
      let outputs;
      // Parameter names stay quoted ("Password": ...): they are SQL / API names, and the export's secret check
      // must not read them as a password written in the code.
      if (d.kind === 'gateway') {
        use('../services/apiClient', 'gatewayRequest');
        const inputs = (d.inputs || []).map((inp, j) => `${q(inp.param.replace(/^@/, ''))}: ${compileExpr(inp.from, scope, `${where}/inputs/${j}/from`, uses)}`);
        call = `gatewayRequest(${q(d.operationId)}, { ${inputs.join(', ')} }, { signal, timeoutMs: ${timeoutMs} })`;
        outputs = (d.outputs || []).map((o) => {
          const pick = { resultSet: o.resultSet, ...(o.jsonColumn !== undefined ? { jsonColumn: o.jsonColumn } : {}), path: o.path || '$' };
          return `      [${q(comp(o.target.component))}, ${q(o.target.property)}, ${lit(pick)}],`;
        });
      } else {
        use('../services/apiClient', 'apiRequest');
        const placeholders = new Set([...d.path.matchAll(/\{([A-Za-z_]\w*)\}/g)].map((m) => m[1]));
        const pathInputs = [];
        const otherInputs = [];
        (d.inputs || []).forEach((inp, j) => {
          const expr = compileExpr(inp.from, scope, `${where}/inputs/${j}/from`, uses);
          (placeholders.has(inp.param) ? pathInputs : otherInputs).push(`${q(inp.param)}: ${expr}`);
        });
        if (pathInputs.length) use('../services/apiClient', 'buildPath');
        const sendsBody = ['POST', 'PUT', 'PATCH'].includes(d.method);
        const pathExpr = pathInputs.length ? `buildPath(${q(d.path)}, { ${pathInputs.join(', ')} })` : q(d.path);
        const options = otherInputs.length ? `{ ${sendsBody ? 'body' : 'query'}: { ${otherInputs.join(', ')} }, signal, timeoutMs: ${timeoutMs} }` : `{ signal, timeoutMs: ${timeoutMs} }`;
        call = `apiRequest(${q(d.method)}, ${pathExpr}, ${options})`;
        outputs = (d.outputs || []).map((o) => `      [${q(comp(o.target.component))}, ${q(o.target.property)}, ${q(o.path || '$')}],`);
      }
      const kindText = d.kind === 'gateway' ? (/^\d+:/.test(String(d.operationId)) ? 'stored procedure' : 'gateway operation') : 'API';
      const head = [`/**`, ` * ${fnName}: ${kindText} ${procedureOf(d)}`];
      if (sendsText.length) head.push(` *   sends  ${sendsText.join('\n *          ')}`);
      if (fillsText.length) head.push(` *   fills  ${fillsText.join('\n *          ')}`);
      if (resetGrids.length) head.push(` *   new rows start the change tracking of ${resetGrids.join(', ')} again`);
      head.push(' * Returns true when it worked; on failure the message shows on the first component it fills.', ' */');
      const readsC = /\bc\./.test(call);
      const readsSt = /\bst\./.test(call);
      return `${head.join('\n')}
export function ${fnName}(ctx = {}) {
${readsC ? '  const c = store.getState().byName(); // what the components show right now\n' : ''}${readsSt ? '  const st = store.getState();\n' : ''}  return loadData(store, ctx, {
    screen: SCREEN,
    name: ${q(fnName)},
    source: ${q(procedureOf(d))},
    call: (signal) => ${call},
    outputs: [${outputs.length ? `\n${outputs.join('\n')}\n    ` : ''}],${resetGrids.length ? `\n    resetGrids: ${lit(resetGrids)},` : ''}
  });
}`;
    });
    if (uses.has('formulaScope')) use('../services/actions', 'formulaScope');
    if (uses.has('evaluateFormulaText')) use('../services/expression', 'evaluateFormulaText');
    if (uses.has('getPath')) use('../services/runtime', 'getPath');
    const byName = sources.map((d) => model.dataSourceFns.get(d.id));
    sections.push(`// ── 3. Data calls ──────────────────────────────────────────────────────────────────────────

${fns.join('\n\n')}

/** The data calls by name (the Refresh / Call steps name them), and design id -> name. */
export const DATA_SOURCES = { ${byName.join(', ')} };
export const DATA_SOURCE_IDS = { ${sources.map((d) => `${key(d.id)}: ${q(model.dataSourceFns.get(d.id))}`).join(', ')} };`);
  }

  // ---- 4. Actions
  const workflows = model.design.workflows || [];
  const triggers = triggersOf(model);
  const scripts = [];
  const stepConsts = new Set();
  const handlers = workflows.map((w) => {
    const nodes = new Map(w.nodes.map((n) => [n.id, n]));
    const scriptName = (n) => safeIdent(`script${toPascal(n.id.replace(/^act_/, ''))}`);
    let number = 0;
    let usesOk = false;
    const emitPath = (nodeId, depth) => {
      const out = [];
      const pad = '  '.repeat(depth);
      let id = nodeId;
      while (id && nodes.has(id)) {
        const n = nodes.get(id);
        number += 1;
        const args = n.action === 'CustomScript' ? {} : toNames(model, n.args || {});
        let fn = '';
        if (n.action === 'CustomScript') {
          fn = `, ${scriptName(n)}`;
          scripts.push(`/** Custom JavaScript (step ${number} of "${w.name}"). \`app\` is the script API: app.get('name.value'), app.set(...), app.navigate(...) */
async function ${scriptName(n)}(app) {
${indentCode(n.args.code, 2)}
}`);
        }
        const call = `await step(${number}, ${q(n.action)}, ${lit(args)}${fn})`;
        out.push(`${pad}// ${number}. ${describeStep(model, n)}`);
        if (n.action === 'Condition' || n.action === 'ResponseCondition') {
          stepConsts.add('FAILED');
          const answer = `answer${number}`;
          const whenTrue = emitPath(n.nextTrue, depth + 1);
          const whenFalse = emitPath(n.nextFalse, depth + 1);
          out.push(`${pad}const ${answer} = ${call};`, `${pad}if (${answer} === FAILED) return false;`);
          if (whenTrue.length) stepConsts.add('YES');
          if (!whenTrue.length && whenFalse.length) stepConsts.add('NO');
          if (whenTrue.length && whenFalse.length) out.push(`${pad}if (${answer} === YES) {`, ...whenTrue, `${pad}} else {`, ...whenFalse, `${pad}}`);
          else if (whenTrue.length) out.push(`${pad}if (${answer} === YES) {`, ...whenTrue, `${pad}}`);
          else if (whenFalse.length) out.push(`${pad}if (${answer} === NO) {`, ...whenFalse, `${pad}}`);
          return out;
        }
        if (n.action === 'StopWorkflow') {
          out.push(`${pad}${call};`, `${pad}return true;`);
          return out;
        }
        stepConsts.add('FAILED');
        if (n.onError) {
          usesOk = true;
          out.push(`${pad}if ((${call}) === FAILED) {`, `${pad}  // It failed:`, `${pad}  ok = false;`, ...emitPath(n.onError, depth + 1), `${pad}  return ok;`, `${pad}}`);
        } else {
          out.push(`${pad}if ((${call}) === FAILED) return false;`);
        }
        id = n.next;
      }
      return out;
    };
    const body = emitPath(w.start, 1);
    const when = (triggers.get(w.id) || []).map((t) => `When ${t}.`);
    return `/**
 * "${w.name}"${when.length ? ` - ${when.join(' ')}` : ''}
 * Resolves true when every step worked. (Design: ${w.id})
 */
export async function ${model.handlerNames.get(w.id)}(ctx) {
  const step = startAction(ctx, SCREEN, ${q(w.name)});
${usesOk ? '  let ok = true;\n' : ''}${body.join('\n')}
  return ${usesOk ? 'ok' : 'true'};
}`;
  });
  if (workflows.length) use('../services/steps', 'startAction', ...[...stepConsts].sort());

  const screenEvents = model.design.screen.events || {};
  const loaders = screenLoadSources(model.design).map((d) => `${model.dataSourceFns.get(d.id)}(ctx)`);
  const todayPickers = todayPickersOf(model.components);
  const openLines = ['  store.getState().reset(); // first state'];
  if (todayPickers.length) use('../services/runtime', 'initialDateValue');
  todayPickers.forEach((c) => openLines.push(`  store.getState().set(${q(c.name)}, 'value', initialDateValue(${lit({ mode: c.props.mode || 'date', defaultValue: 'today' })})); // today`));
  if (loaders.length) openLines.push(`  await Promise.all([${loaders.join(', ')}]); // load the data`);
  if (screenEvents.onLoad) openLines.push(`  await ${model.handlerNames.get(screenEvents.onLoad)}(ctx); // "When the screen opens"`);
  const life = [
    `/** The screen opens (or its parameters change): start from its first state${loaders.length ? ', load its data' : ''}${screenEvents.onLoad ? ', run its "When the screen opens" action' : ''}. */
export async function openScreen(ctx) {
${openLines.join('\n')}
}`,
  ];
  if (screenEvents.onFocus) {
    life.push(`/** The screen comes into view again (e.g. back from another screen). */
export function showScreen(ctx) {
  return ${model.handlerNames.get(screenEvents.onFocus)}(ctx);
}`);
  }
  sections.push(`// ── 4. Actions ──────────────────────────────────────────────────────────────────────────────
// Each step is done by services/actions.js (the same code as the Studio preview); FAILED = the step did not work.
${scripts.length ? `\n${scripts.join('\n\n')}\n` : ''}
${[...life, ...handlers].join('\n\n')}`);

  const order = ['../services/screenStore', '../services/dataLoader', '../services/apiClient', '../services/steps', '../services/actions', '../services/expression', '../services/runtime'];
  const importLines = [...imports.keys()]
    .sort((x, y) => order.indexOf(x) - order.indexOf(y))
    .map((mod) => `import { ${[...imports.get(mod)].join(', ')} } from '${mod}';`);
  return `/**
 * "${model.title}" - what the screen does. The UI is in ./${route}.jsx.
 * Generated by the Studio from screen ${model.entry.screenId}, design version ${model.entry.designVersionNo}.
 * Change the design in the Studio and export again; changes made here by hand are replaced.
 *
 *   1. Settings     component names, parameters, validation rules
 *   2. State        what each component shows when the screen opens
 *   3. Data calls   one function per stored procedure / API: what it sends, which component gets the answer
 *   4. Actions      what happens when the screen opens and when something is pressed, changed or selected
 *
 * Debug: Development / Testing builds write each action step and data call to the console, e.g.
 *   [${route}] ▶ ${(workflows[0] && workflows[0].name) || 'Action name'}
 *   [${route}]   ✓ 1 Validate                           2 ms
 */
${importLines.join('\n')}

${sections.join('\n\n')}
`;
}

// ---------------------------------------------------------------- UI file
function screenFile(model) {
  const usedTypes = new Set();
  const comp = (id) => nameOfId(model, id);
  const renderScope = { state: 'st', params: 'params', event: null, kind: 'render', readable: true, component: (id, p) => `c.${comp(id)}${optDot(p)}` };
  const renderUses = new Set();
  let usesFragment = false;
  let usesSet = false;
  let usesSetProps = false;
  const handlerCall = (wfId) => `logic.${model.handlerNames.get(wfId)}`;
  // Which data call fills a component (for its comment).
  const filledBy = new Map();
  (model.design.dataSources || []).forEach((d) => (d.outputs || []).forEach((o) => filledBy.set(o.target.component, model.dataSourceFns.get(d.id))));

  let usesDock = false;
  const docked = (ch, depth) => {
    const dock = ch.type === 'Container' && ch.props && ch.props.dock;
    if (!dock || dock === 'none') return renderComponent(ch, depth);
    usesDock = true;
    const pad = '  '.repeat(depth);
    return `${pad}<DockSlot dock=${q(dock)}>\n${renderComponent(ch, depth + 1)}\n${pad}</DockSlot>`;
  };

  const renderComponent = (c, depth) => {
    const tag = rnName(c.type);
    usedTypes.add(tag);
    const pad = '  '.repeat(depth);
    const state = model.state.get(c.id);
    const attrs = [`testID=${q(c.name)}`];
    const props = c.props || {};
    const designOnly = DESIGN_ONLY_PROPS[c.type] || [];
    const me = `c.${c.name}`;
    if (c.type === 'CascadingDropdown') {
      const parent = model.componentById.get(props.parentId);
      attrs.push('cascading');
      attrs.push(`parentValue={c.${comp(props.parentId)}.value}`);
      if (parent && parent.props && typeof parent.props.label === 'string') attrs.push(jsxAttr('parentLabel', parent.props.label));
    }
    Object.keys(props)
      .sort()
      .forEach((k) => {
        if (k in state || designOnly.includes(k)) return;
        const v = props[k];
        attrs.push(isExpr(v) ? `${k}={${compileExpr(v, renderScope, `/screens/${model.entry.screenId}/components/${c.id}/props/${k}`, renderUses)}}` : jsxAttr(k, v));
      });
    const common = c.common || {};
    ['visible', 'enabled', 'responsive'].forEach((k) => {
      if (common[k] === undefined || k in state) return;
      attrs.push(isExpr(common[k]) ? `${k}={${compileExpr(common[k], renderScope, `/screens/${model.entry.screenId}/components/${c.id}/common/${k}`, renderUses)}}` : jsxAttr(k, common[k]));
    });
    if (c.style && Object.keys(c.style).length) attrs.push(jsxAttr('style', c.style));
    Object.keys(state)
      .sort()
      .forEach((k) => attrs.push(`${k}={${me}${dot(k)}}`));

    const ev = c.events || {};
    const block = (param, lines) => `(${param}) => {\n${lines.map((l) => `${pad}    ${l}`).join('\n')}\n${pad}  }`;
    if (VALUE_INPUTS[c.type]) {
      usesSet = true;
      const lines = [`set(${q(c.name)}, 'value', value);`];
      if ('error' in state) lines.push(`if (${me}.error) set(${q(c.name)}, 'error', null); // corrected: drop its message`);
      cascadeChildren(model.components, c.id).forEach((childId) => lines.push(`set(${q(comp(childId))}, 'value', null); // depends on ${c.name}`));
      if (ev.onChange) lines.push(`${handlerCall(ev.onChange)}({ ...ctx, event: { value } });`);
      attrs.push(`${VALUE_INPUTS[c.type]}={${block('value', lines)}}`);
    }
    if (c.type === 'Modal') {
      usesSet = true;
      const lines = [`set(${q(c.name)}, 'open', false);`];
      if (ev.onClose) lines.push(`${handlerCall(ev.onClose)}({ ...ctx, event: {} });`);
      attrs.push(`onClose={${block('', lines)}}`);
    }
    if (model.editableGrids.has(c.id)) {
      usesSetProps = true;
      attrs.push(`onEdit={(patch) => setProps(${q(c.name)}, patch)}`);
    }
    if (c.type === 'Tabs') {
      usesSet = true;
      const lines = [`set(${q(c.name)}, 'activeTab', event.tabId);`];
      if (ev.onTabChange) lines.push(`${handlerCall(ev.onTabChange)}({ ...ctx, event });`);
      attrs.push(`onTabChange={${block('event', lines)}}`);
    }
    if (c.type === 'StepWizard') {
      usesSet = true;
      const lines = [`set(${q(c.name)}, 'activeStep', event.stepId);`];
      if (ev.onStepChange) lines.push(`${handlerCall(ev.onStepChange)}({ ...ctx, event });`);
      attrs.push(`onStepChange={${block('event', lines)}}`);
      // Next checks only the fields of the current step.
      attrs.push(`onValidateStep={(stepId) => ctx.host.validate(${q(`${c.name}#`)} + stepId)}`);
    }
    Object.entries(ev)
      .sort(([x], [y]) => x.localeCompare(y))
      .forEach(([name, wfId]) => {
        const propName = eventPropOf(model.entry, c, name);
        if (!wfId || !propName) return;
        attrs.push(`${propName}={(event) => ${handlerCall(wfId)}({ ...ctx, event: event || {} })}`);
      });
    if (c.type === 'DataGrid' && model.dataSourceByTarget.has(c.id)) {
      attrs.push(`onRetry={() => logic.${model.dataSourceFns.get(model.dataSourceByTarget.get(c.id))}(ctx)}`);
    }

    const actionsRun = Object.entries(ev)
      .filter(([, wfId]) => wfId && model.handlerNames.has(wfId))
      .map(([name, wfId]) => `${name.replace(/^on/, '').toLowerCase()}: "${(model.design.workflows || []).find((w) => w.id === wfId).name}"`);
    const note = [c.name, labelOfType(c.type), filledBy.has(c.id) ? `data from ${filledBy.get(c.id)}()` : '', ...actionsRun].filter(Boolean).join(' · ');
    const comment = `${pad}{/* ${note} */}\n`;
    const open = `${comment}${pad}<${tag}\n${attrs.map((a) => `${pad}  ${a}`).join('\n')}`;
    if ((c.type === 'Container' || c.type === 'Modal' || c.type === 'Accordion') && c.children && c.children.length) {
      const inner = c.children.map((ch) => (c.type === 'Container' ? docked(ch, depth + 1) : renderComponent(ch, depth + 1)));
      return `${open}\n${pad}>\n${inner.join('\n')}\n${pad}</${tag}>`;
    }
    const slotsOf = (ids, kidsDepth, key2) =>
      ids.map((slot) => {
        const kids = (c.slots && c.slots[slot]) || [];
        return key2(slot, kids.map((ch) => renderComponent(ch, kidsDepth)).join('\n'));
      });
    if (c.type === 'Tabs' || c.type === 'StepWizard') {
      usesFragment = true;
      const list = c.type === 'Tabs' ? props.tabs || [] : props.steps || [];
      const slots = slotsOf(
        list.map((x) => x.id),
        depth + 4,
        (slot, inner) => `${pad}    ${q(slot)}: (\n${pad}      <Fragment>\n${inner}\n${pad}      </Fragment>\n${pad}    ),`,
      );
      return `${open}\n${pad}  slots={{\n${slots.join('\n')}\n${pad}  }}\n${pad}/>`;
    }
    if (c.type === 'Columns') {
      usesFragment = true;
      const slots = slotsOf(
        Array.from({ length: props.count }, (_, i) => `col${i + 1}`),
        depth + 3,
        (slot, inner) => `${pad}    <Fragment key=${q(slot)}>\n${inner}\n${pad}    </Fragment>,`,
      );
      return `${open}\n${pad}  slots={[\n${slots.join('\n')}\n${pad}  ]}\n${pad}/>`;
    }
    return `${open}\n${pad}/>`;
  };

  const roots = model.design.components || [];
  const screenSettings = model.design.screen || {};
  const hideHeader = screenSettings.hideHeader === true;
  const hasBackground = Boolean(resolveBackground(screenSettings.background));
  const rootDock = (c) => (c.type === 'Container' && c.props && c.props.dock) || 'none';
  const fixedTop = roots.filter((c) => rootDock(c) === 'top').map((c) => renderComponent(c, 4));
  const fixedBottom = roots.filter((c) => rootDock(c) === 'bottom').map((c) => renderComponent(c, 4));
  const scrolling = roots.filter((c) => !['top', 'bottom'].includes(rootDock(c)));
  const rootDockLayout = scrolling.some((c) => rootDock(c) !== 'none');
  // The app draws edge to edge (behind the status bar and the phone's navigation bar): keep content clear of them.
  const insetPadding = [
    ...(hideHeader && !fixedTop.length ? ['paddingTop: insets.top + theme.spacing.md'] : []),
    ...(!fixedBottom.length ? ['paddingBottom: insets.bottom + theme.spacing.lg * 2'] : []),
  ];
  const contentStyles = ['styles.content', ...(rootDockLayout ? ['styles.contentFill'] : []), ...(insetPadding.length ? [`{ ${insetPadding.join(', ')} }`] : [])];
  const contentStyle = contentStyles.length === 1 ? contentStyles[0] : `[${contentStyles.join(', ')}]`;
  const body = rootDockLayout ? `        <DockLayout>\n${scrolling.map((c) => docked(c, 5)).join('\n')}\n        </DockLayout>` : scrolling.map((c) => renderComponent(c, 4)).join('\n');
  const all = `${body}\n${fixedTop.join('\n')}\n${fixedBottom.join('\n')}`;
  const usesFormula = renderUses.has('renderFormula');
  const usesSt = usesFormula || /\bst\.(variables|app)\b/.test(all);

  const componentImports = [...usedTypes].sort().map((t) => `import ${t} from '../components/${t}';`);
  const imports = [
    ...(usesFragment ? ["import { Fragment } from 'react';"] : []),
    "import { ScrollView, StyleSheet, Text, View } from 'react-native';",
    "import { Stack } from 'expo-router';",
    ...(hideHeader ? ["import { StatusBar } from 'expo-status-bar';"] : []),
    "import { useSafeAreaInsets } from 'react-native-safe-area-context';",
    "import { useScreen } from '../services/useScreen';",
    ...(usesFormula ? ["import { renderFormula } from '../services/actions';"] : []),
    "import { theme } from '../theme/theme';",
    "import LoadingOverlay from '../components/LoadingOverlay';",
    ...(hasBackground ? ["import ScreenBackground from '../components/ScreenBackground';"] : []),
    ...(usesDock ? [`import ${rootDockLayout ? 'DockLayout, ' : ''}{ DockSlot } from '../components/DockLayout';`] : []),
    ...componentImports,
    `import * as logic from './${model.routeName}.logic';`,
  ];
  const fields = ['c'];
  if (usesSet) fields.push('set');
  if (usesSetProps) fields.push('setProps');
  if (/\bctx\b/.test(all)) fields.push('ctx');
  if (/\bparams\b/.test(all)) fields.push('params');
  if (usesSt) fields.push('st');
  fields.push('parameterErrors');
  const loader = screenSettings.loaderConfig || {};
  const loaderAttrs = ['store={logic.store}'];
  if (loader.message !== undefined && loader.message !== 'Loading data...') loaderAttrs.push(jsxAttr('message', loader.message));
  if (loader.size === 'small') loaderAttrs.push('size="small"');
  if (loader.blocking === false) loaderAttrs.push('blocking={false}');
  if (loader.showCancel === true) loaderAttrs.push('showCancel');
  // Header example from this screen: c.seatPicker.value
  const sample = model.components.find((x) => model.state.get(x.id) && Object.keys(model.state.get(x.id)).length);
  const sampleProp = sample && ('value' in model.state.get(sample.id) ? 'value' : Object.keys(model.state.get(sample.id)).sort()[0]);
  const example = sample ? `c.${sample.name}.${sampleProp}` : 'c.componentName.value';
  const formulaNames = usesFormula ? '\nconst { NAMES } = logic; // formulas find components by name\n' : '';
  return `/**
 * "${model.title}" - what the screen shows. What it does (data calls, actions, rules) is in ./${model.routeName}.logic.js.
 * Generated by the Studio from screen ${model.entry.screenId}, design version ${model.entry.designVersionNo}.
 *
 * Components are read by their Studio name: ${example}
 * Each event calls the logic: onPress={(event) => logic.onSomething({ ...ctx, event })}
 */
${imports.join('\n')}
${formulaNames}
export default function ${model.pascal}Screen() {
  // Everything the UI needs from the logic: c = components by name, set = change one, ctx = for actions.
  const { ${fields.join(', ')} } = useScreen(logic);
  // Space of the status bar and the phone's navigation bar (the app draws behind them).
  const insets = useSafeAreaInsets();

  // Missing or wrong screen parameters: show what is wrong instead of the screen.
  if (parameterErrors.length) {
    return (
      <View style={{ padding: 20 }}>
        <Text accessibilityRole="alert">{parameterErrors.join('\\n')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
${hasBackground ? `      <ScreenBackground background={${lit(screenSettings.background)}} />\n` : ''}${hideHeader ? '      <StatusBar style="dark" />\n' : ''}${fixedTop.length ? `      {/* Fixed at the top */}\n      <View style={${hideHeader ? '[styles.dockTop, { paddingTop: insets.top }]' : 'styles.dockTop'}}>\n${fixedTop.join('\n')}\n      </View>\n` : ''}      <ScrollView style={styles.scroll} contentContainerStyle={${contentStyle}} testID=${q(`screen-${model.routeName}`)}>
        <Stack.Screen options={{ title: ${q(model.title)}${hideHeader ? ', headerShown: false' : ''} }} />
${body}
      </ScrollView>
${fixedBottom.length ? `      {/* Fixed at the bottom */}\n      <View style={[styles.dockBottom, { paddingBottom: insets.bottom + theme.spacing.sm }]}>\n${fixedBottom.join('\n')}\n      </View>\n` : ''}      {/* Shown while data loads */}
      <LoadingOverlay ${loaderAttrs.join(' ')} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  scroll: { flex: 1 },
${fixedTop.length ? '  dockTop: { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.xs },\n' : ''}${fixedBottom.length ? '  dockBottom: { paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.sm },\n' : ''}  content: { padding: theme.spacing.md, paddingBottom: theme.spacing.lg * 2 },
${rootDockLayout ? '  contentFill: { flexGrow: 1 },\n' : ''}});
`;
}

function generateScreenFiles(entry) {
  // The generated code uses the developer's component names (txtMobileNo), not the Studio's ids (cmp_...).
  const { design, studioIds } = withComponentNames(entry.design);
  const model = buildScreenModel({ ...entry, design });
  model.studioIds = studioIds;
  const files = [
    // Expo Router: every file in app/ is a route; it only points to the screen.
    {
      path: model.files.route,
      content: `// Route /${model.routeName}: the screen is screens/${model.routeName}.jsx (UI) and screens/${model.routeName}.logic.js (logic).\nexport { default } from '../screens/${model.routeName}';\n`,
    },
    { path: model.files.screen, content: screenFile(model) },
    { path: model.files.logic, content: logicFile(model) },
  ];
  return { model, files };
}

/** Why a designable component is not generated yet (catalog plannedPhase / nativeLibrary). */
function plannedReason(def) {
  const lib = def.nativeLibrary ? ` (using ${def.nativeLibrary})` : '';
  return `${def.label} generation${lib} is planned for Phase ${def.plannedPhase || 5}; it can be designed and saved now.`;
}

/**
 * Lists everything this generator version cannot emit for a valid design, without throwing,
 * so an export check can report all blocking issues at once (same rules as collect()).
 */
function generationSupportIssues(entry) {
  const issues = [];
  const ptrBase = `/screens/${entry.screenId}`;
  const visit = (list, ptr) =>
    (list || []).forEach((c, i) => {
      const cptr = `${ptrBase}${ptr}/${i}`;
      const def = COMPONENT_TYPES[c.type];
      if (!def) return; // reported by the validator
      const name = `${entry.screenName}: ${c.name || c.id}`;
      if (!def.generated) {
        issues.push({ field: `${cptr}/type`, message: `${name} - ${plannedReason(def)}` });
      }
      Object.keys(c.events || {}).forEach((ev) => {
        if (c.events[ev] && !eventSupported(entry, c, ev)) {
          issues.push({ field: `${cptr}/events/${ev}`, message: `${name} - ${c.type}.${ev} generation is planned for Phase 5.` });
        }
      });
      if (c.children) visit(c.children, `${ptr}/${i}/children`);
      if (c.slots)
        Object.keys(c.slots)
          .sort()
          .forEach((slot) => visit(c.slots[slot], `${ptr}/${i}/slots/${slot}`));
    });
  visit(entry.design && entry.design.components, '/components');
  return issues;
}

module.exports = { generateScreenFiles, generationSupportIssues };
