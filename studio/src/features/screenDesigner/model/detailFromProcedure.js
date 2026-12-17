/**
 * "Details from stored procedure": the read-only partner of "Form from stored procedure". Turns the result
 * columns of an allowed procedure (e.g. Cert_Get_sp) into a card of Display Fields - optional title, one or two
 * columns, optional icons - plus a data source whose inputs are matched by name and whose outputs fill the fields
 * (first row). The data source loads when the screen opens.
 * Pure: returns a new design; the caller applies it as one undo step.
 */
import { allNodes, createNode, insertNode } from './treeOps';
import { autoMatchInputs, createDataSource, firstRowPath } from './dataSourceOps';
import { labelFor } from './formFromProcedure';
import { freeComponentName } from '@app-template/shared/componentNameRules';

const ROOT = { parentId: null, slot: null };
const STANDARD = /^(MsgCode|MsgDesc)$/i;

/** Icon suggested for a column name (Bootstrap icon name), or ''. */
export function iconFor(column) {
  const c = String(column).toLowerCase();
  const rules = [
    [/location|site|place|address|city|plant|branch/, 'geo-alt'],
    [/period|date|day|from|to$|due|time|week|month|year/, 'calendar'],
    [/status|state|stage/, 'flag'],
    [/type|category|kind|class/, 'file-earmark-text'],
    [/by$|name|user|owner|approver|employee|person|raised|customer/, 'person'],
    [/amount|price|cost|value|total|salary|rate/, 'currency-rupee'],
    [/phone|mobile/, 'telephone'],
    [/mail/, 'envelope'],
    [/centre|center|department|dept|work|team|division/, 'wrench'],
    [/remark|comment|note|desc/, 'chat-left-text'],
  ];
  const hit = rules.find(([re]) => re.test(c));
  return hit ? hit[1] : '';
}

/** Suggested field for one result column: { column, label, include, icon }. ID and MsgCode/MsgDesc columns start excluded. */
export function suggestDetailField(column) {
  const include = !STANDARD.test(column) && !/(ID|Id)$/.test(column);
  // "PeriodText" -> "Period", "ApproverText" -> "Approver".
  const label = labelFor(String(column).replace(/(.)(Text|Display)$/, '$1'));
  return { column, label, include, icon: iconFor(column) };
}

/** A likely title column ("CertTitle", "OrderNo", "Name"), or ''. */
export function guessTitleColumn(columns) {
  const list = columns || [];
  return list.find((c) => /title$/i.test(c)) || list.find((c) => /(no|number)$/i.test(c)) || '';
}

const camel = (text) => {
  const parts = String(text)
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const joined = parts.map((p, i) => (i === 0 ? p.charAt(0).toLowerCase() + p.slice(1) : p.charAt(0).toUpperCase() + p.slice(1))).join('');
  return /^[a-z]/.test(joined) ? joined : `item${joined}`;
};

/** The wished name if it is valid and free, else a valid one close to it (rules: shared/componentNameRules). */
function freeName(design, base) {
  return freeComponentName(base, allNodes(design).map((x) => x.node.name));
}

/** Component types the card needs (to check they are published). */
export const detailTypesNeeded = ({ fields = [], columns = 2, titleColumn = '' }) => [
  'Container',
  'DisplayField',
  ...(columns === 2 && fields.filter((f) => f.include).length > 1 ? ['Columns'] : []),
  ...(titleColumn ? ['Text'] : []),
];

/**
 * Builds the card. options: { operationId, title (card / component names), parameters (procedure parameters, for input
 * matching), fields (from suggestDetailField, edited), titleColumn, columns (1 | 2), showLabels, showIcons, masters }.
 * Returns { design, containerId, dataSourceId, fieldIds }.
 */
export function buildDetailFromProcedure(design, options) {
  const {
    operationId,
    title = 'Details',
    parameters = [],
    fields = [],
    titleColumn = '',
    columns = 2,
    showLabels = true,
    showIcons = true,
    masters = {},
  } = options;
  if (!operationId) throw new Error('Choose a stored procedure.');
  const chosen = fields.filter((f) => f.include && f.column !== titleColumn);
  if (!chosen.length && !titleColumn) throw new Error('Include at least one column.');
  const missing = detailTypesNeeded({ fields: chosen.map((f) => ({ ...f, include: true })), columns, titleColumn }).filter((t) => !masters[t]);
  if (missing.length) throw new Error(`Not published as master components: ${missing.join(', ')}. Ask the Admin to publish them.`);

  const make = (d, type, name, props) => {
    const node = createNode(d, type);
    node.name = freeName(d, name);
    node.props = { ...node.props, ...props };
    node.masterComponentId = masters[type];
    return node;
  };

  let d = design;
  const base = camel(title);
  const card = make(d, 'Container', `${base}Card`, { direction: 'vertical', border: true });
  d = insertNode(d, ROOT, (d.components || []).length, card);
  const inCard = { parentId: card.id, slot: null };
  const outputs = [];
  let index = 0;
  if (titleColumn) {
    const heading = make(d, 'Text', `${base}Title`, { text: labelFor(titleColumn), variant: 'heading3' });
    d = insertNode(d, inCard, index, heading);
    index += 1;
    outputs.push({ resultSet: 0, path: firstRowPath(titleColumn), target: { component: heading.id, property: 'text' } });
  }
  const twoColumns = columns === 2 && chosen.length > 1;
  let cols = null;
  if (twoColumns) {
    cols = make(d, 'Columns', `${base}Columns`, { count: 2, gap: 'md', phone: 'keep' });
    d = insertNode(d, inCard, index, cols);
  }
  const fieldIds = [];
  chosen.forEach((f, i) => {
    const node = make(d, 'DisplayField', `${camel(f.column)}Field`, {
      label: showLabels ? f.label : '',
      emptyText: '—',
      ...(showIcons && f.icon ? { icon: f.icon, iconPosition: 'left' } : {}),
    });
    // Two columns: fill left then right, top to bottom (1 3 5 | 2 4 6 reads row by row).
    const ref = twoColumns ? { parentId: cols.id, slot: i % 2 === 0 ? 'col1' : 'col2' } : inCard;
    const at = twoColumns ? Math.floor(i / 2) : index + i;
    d = insertNode(d, ref, at, node);
    fieldIds.push(node.id);
    outputs.push({ resultSet: 0, path: firstRowPath(f.column), target: { component: node.id, property: 'value' } });
  });

  const ds = {
    ...createDataSource(d, 'gateway'),
    operationId,
    inputs: autoMatchInputs(parameters, d),
    outputs,
    loadOn: 'screenLoad',
  };
  d = { ...d, dataSources: [...(d.dataSources || []), ds] };
  return { design: d, containerId: card.id, dataSourceId: ds.id, fieldIds };
}
