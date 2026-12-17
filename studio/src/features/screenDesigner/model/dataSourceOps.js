/**
 * Pure helpers for screen data sources (FR-BND-001..005): creation, input matching by name,
 * bindable target properties, and preview values for the canvas.
 */
import { gatewayOutput, jsonPath } from '@app-template/services/runtime';
import { allNodes } from './treeOps';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function newDataSourceId(design) {
  const taken = new Set((design.dataSources || []).map((d) => d.id));
  for (;;) {
    let s = '';
    for (let i = 0; i < 8; i += 1) s += ID_ALPHABET[Math.floor(Math.random() * ID_ALPHABET.length)];
    if (!taken.has(`bnd_${s}`)) return `bnd_${s}`;
  }
}

export function createDataSource(design, kind) {
  const base = { id: newDataSourceId(design), kind, inputs: [], outputs: [], loadOn: 'screenLoad' };
  return kind === 'gateway' ? { ...base, operationId: '' } : { ...base, endpointId: null, method: 'GET', path: '/' };
}

/** Component properties a data source output can fill, per component type. */
const BINDABLE = {
  DataGrid: ['rows'],
  Dropdown: ['options', 'value'],
  CascadingDropdown: ['options', 'value'],
  ListBox: ['items', 'value'],
  DisplayField: ['value'],
  TextBox: ['value'],
  OTPInput: ['value'],
  BarcodeScan: ['value'],
  Button: ['text'],
  // CR-002
  Text: ['text'],
  Checkbox: ['value'],
  RadioGroup: ['options', 'value'],
  Switch: ['value'],
  SearchBox: ['value'],
  Image: ['source'],
  MetricCard: ['value', 'trend'],
  Chart: ['data'],
  ProgressBar: ['value', 'max'],
  // Increment 74
  Workflow: ['rows'],
  CardList: ['rows'],
  NumberInput: ['value'],
  ChipSelect: ['items', 'value'],
  StatusBadge: ['value'],
  LocationCapture: ['value'],
  // Increment 88
  SeatMap: ['seats', 'value'],
  Map: ['markers'],
};
export const bindableProperties = (type) => BINDABLE[type] || [];

/** Components that can receive data, as { id, name, type }. */
export function bindableTargets(design) {
  return allNodes(design)
    .map(({ node }) => node)
    .filter((n) => bindableProperties(n.type).length)
    .map((n) => ({ id: n.id, name: n.name, type: n.type }));
}

/** Components whose value can feed an input (FR-BND-002). */
const VALUE_TYPES = [
  'BarcodeScan', 'OTPInput', 'TextBox', 'Dropdown', 'CascadingDropdown', 'ListBox', 'DatePicker', 'DisplayField', 'Checkbox', 'RadioGroup', 'Switch', 'SearchBox',
  'NumberInput', 'ChipSelect', 'SignaturePad', 'LocationCapture', 'StatusBadge', 'SeatMap',
];
export function valueSources(design) {
  return allNodes(design)
    .map(({ node }) => node)
    .filter((n) => VALUE_TYPES.includes(n.type))
    .map((n) => ({ id: n.id, name: n.name, type: n.type }));
}

const norm = (s) =>
  String(s || '')
    .replace(/^@/, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toLowerCase();

/**
 * Stored-procedure parameters match automatically by name (FR-BND-002): a screen parameter,
 * a component (name, or name + "Filter"/"Input"/"Field" suffix) or a variable with the same name.
 * Already-mapped parameters keep their mapping (manual override wins).
 */
export function autoMatchInputs(parameters, design, existing = []) {
  const kept = new Map(existing.map((i) => [norm(i.param), i]));
  const params = (design.screen?.parameters || []).map((p) => p.name);
  const comps = valueSources(design);
  const vars = design.variables || [];
  const result = [];
  (parameters || [])
    .filter((p) => p.direction !== 'out')
    .forEach((p) => {
      const key = norm(p.name);
      if (kept.has(key)) {
        result.push(kept.get(key));
        return;
      }
      const sp = params.find((n) => norm(n) === key);
      if (sp) {
        result.push({ param: p.name, from: { type: 'screenParam', name: sp } });
        return;
      }
      const comp = comps.find((c) => [key, `${key}filter`, `${key}input`, `${key}field`, `${key}search`].includes(norm(c.name)));
      if (comp) {
        result.push({ param: p.name, from: { type: 'component', id: comp.id, property: 'value' } });
        return;
      }
      const v = vars.find((x) => norm(x.id.replace(/^var_/, '')) === key);
      if (v) result.push({ param: p.name, from: { type: 'variable', id: v.id } });
    });
  return result;
}

/** Path suggestions for an output: rows ("$", "$[0].Field") or a JSON column's discovered paths. */
export function pathSuggestions(resultSet, jsonColumn) {
  if (!resultSet) return ['$'];
  if (jsonColumn) {
    const f = resultSet.fields.find((x) => x.name === jsonColumn);
    return ['$', ...((f && f.jsonPaths) || [])];
  }
  return ['$', ...resultSet.fields.map((f) => `$[0].${f.name}`)];
}

/** Value for one output of a preview response (same mapping as the generated app). */
export function outputValue(dataSource, response, output) {
  if (dataSource.kind === 'gateway') return gatewayOutput(response, output);
  return jsonPath(response, output.path || '$');
}

/** { componentId: { property: value } } for the canvas, from one data source's preview response. */
export function previewValues(dataSource, response) {
  const values = {};
  (dataSource.outputs || []).forEach((o) => {
    if (!o.target?.component || !o.target.property) return;
    values[o.target.component] = { ...(values[o.target.component] || {}), [o.target.property]: outputValue(dataSource, response, o) };
  });
  return values;
}

/** Human-readable source of an input, for compact lists. */
export function describeSource(from, nameById) {
  if (from === null || from === undefined) return '—';
  if (typeof from !== 'object') return JSON.stringify(from);
  switch (from.type) {
    case 'component':
      return `${nameById.get(from.id) || from.id}.${from.property}`;
    case 'screenParam':
      return `screen parameter ${from.name}`;
    case 'variable':
      return `variable ${from.id.replace(/^var_/, '')}`;
    default:
      return from.type;
  }
}

/** The data source that fills `property` of component `componentId`, or null. */
export function sourceFilling(design, componentId, property = 'options') {
  return (design.dataSources || []).find((d) => (d.outputs || []).some((o) => o.target?.component === componentId && o.target?.property === property)) || null;
}

/**
 * "Fill from stored procedure" for list components (Dropdown, Radio group, List box): the rows of the
 * procedure's first result set become the options; valueField / displayField pick the columns.
 * Reuses the data source that already fills the options, or adds one that loads when the screen opens.
 * Returns { design, dataSourceId }.
 */
export function fillOptionsFromProcedure(design, componentId, { operationId, valueField, displayField, loadOn = 'screenLoad' }) {
  if (!operationId) throw new Error('Choose a stored procedure.');
  if (!valueField || !displayField) throw new Error('Choose the value and display columns.');
  const next = JSON.parse(JSON.stringify(design));
  const node = allNodes(next).find((x) => x.node.id === componentId)?.node;
  if (!node) throw new Error('Component not found.');
  const output = { resultSet: 0, path: '$', target: { component: componentId, property: 'options' } };
  let ds = sourceFilling(next, componentId, 'options');
  if (ds && ds.kind === 'gateway') {
    if (ds.operationId !== operationId) ds.inputs = [];
    ds.operationId = operationId;
    ds.outputs = [...(ds.outputs || []).filter((o) => !(o.target?.component === componentId && o.target?.property === 'options')), output];
  } else {
    if (ds) ds.outputs = ds.outputs.filter((o) => !(o.target?.component === componentId && o.target?.property === 'options'));
    ds = { ...createDataSource(next, 'gateway'), operationId, outputs: [output], loadOn };
    next.dataSources = [...(next.dataSources || []), ds];
  }
  node.props = { ...(node.props || {}), valueField, displayField, options: { source: 'static', items: [] } };
  return { design: next, dataSourceId: ds.id };
}

/** "$[0].Location" for a plain column, "$[0]["Week Year"]" otherwise. */
export const firstRowPath = (column) => (/^[A-Za-z_]\w*$/.test(column) ? `$[0].${column}` : `$[0][${JSON.stringify(column)}]`);

const SUFFIXES = ['field', 'box', 'text', 'label', 'value', 'display', 'input', 'badge'];
/** Comparable keys of a name: "locationField" -> ["locationfield", "location"], "PeriodText" -> ["periodtext", "period"]. */
function matchKeys(text) {
  const n = norm(text);
  if (!n) return [];
  const keys = [n];
  SUFFIXES.forEach((s) => {
    if (n.length > s.length && n.endsWith(s)) keys.push(n.slice(0, -s.length));
  });
  return keys;
}

/** Property a single result value fills on a component: Text -> text, value-bindable -> value, else none. */
function singleValueProperty(type) {
  const props = bindableProperties(type);
  if (type === 'Text' || type === 'Button') return props.includes('text') ? 'text' : null;
  return props.includes('value') ? 'value' : null;
}

/**
 * Result columns -> components by name or label (FR-BND-003 convenience, like autoMatchInputs):
 * column "Location" fills locationField / location / a field labelled "Location"; "PeriodText" fills periodField.
 * Only first-row values (path "$[0].Column") into components that show one value (Display Field, Text, inputs...).
 * Existing outputs are kept; a component or column already used is not matched again.
 * Returns { outputs, added: [{ column, componentId, name, property }] }.
 */
export function autoMatchOutputs(design, columns, existing = [], resultSet = 0) {
  const outputs = [...existing];
  const usedTargets = new Set(existing.map((o) => o.target?.component).filter(Boolean));
  const usedColumns = new Set(existing.filter((o) => (o.resultSet ?? 0) === resultSet).map((o) => String(o.path || '')));
  const candidates = allNodes(design)
    .map(({ node }) => node)
    .map((node) => ({ node, property: singleValueProperty(node.type) }))
    .filter((c) => c.property && !usedTargets.has(c.node.id))
    .map((c) => ({ ...c, keys: [...matchKeys(c.node.name), ...(typeof c.node.props?.label === 'string' ? matchKeys(c.node.props.label) : [])] }));
  const added = [];
  (columns || []).forEach((column) => {
    const path = firstRowPath(column);
    if (usedColumns.has(path)) return;
    const keys = matchKeys(column);
    // Exact name first, then a name / label without its suffix.
    const hit = candidates.find((c) => !usedTargets.has(c.node.id) && c.keys[0] === keys[0]) || candidates.find((c) => !usedTargets.has(c.node.id) && c.keys.some((k) => keys.includes(k)));
    if (!hit) return;
    usedTargets.add(hit.node.id);
    usedColumns.add(path);
    outputs.push({ resultSet, path, target: { component: hit.node.id, property: hit.property } });
    added.push({ column, componentId: hit.node.id, name: hit.node.name, property: hit.property });
  });
  return { outputs, added };
}
