/**
 * "Generate form from stored procedure": turns the parameters of an allowed procedure into a form -
 * a container with one field per parameter, a Save button, a data source whose inputs are mapped to the
 * fields, and a Save action: Validate -> Call & check result -> (optional) Reset form.
 * Pure: returns a new design; the caller applies it as one undo step.
 */
import { createNode, insertNode, allNodes } from './treeOps';
import { createDataSource } from './dataSourceOps';
import { bindEvent, createWorkflow, insertSpCallTemplate } from './workflowOps';
import { freeComponentName } from '@app-template/shared/componentNameRules';

const ROOT = { parentId: null, slot: null };
const TEXT = ['varchar', 'nvarchar', 'char', 'nchar', 'text', 'ntext', 'uniqueidentifier', 'xml', 'sysname'];
const INTEGER = ['int', 'bigint', 'smallint', 'tinyint'];
const DECIMAL = ['decimal', 'numeric', 'money', 'smallmoney', 'float', 'real'];
const DATES = ['date', 'datetime', 'datetime2', 'smalldatetime', 'datetimeoffset', 'time'];
/** Parameters usually filled by the server or the session, not typed by the user. */
const AUDIT = /^(user(id|code)?|createdby|modifiedby|changedby|updatedby|savedby|loginuser|currentuser)$/i;

/** "EmployeeName" -> "Employee name", "DepartmentID" -> "Department", "date_of_birth" -> "Date of birth". */
export function labelFor(param) {
  const words = String(param)
    .replace(/^@/, '')
    .replace(/(ID|Id)$/, (m, _x, offset) => (offset > 0 ? '' : m))
    .replace(/[_\s]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return String(param);
  const first = /^[A-Z]{2,}$/.test(words[0]) ? words[0] : words[0].charAt(0).toUpperCase() + words[0].slice(1).toLowerCase();
  return [first, ...words.slice(1).map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase()))].join(' ');
}

const camel = (text) => {
  const parts = String(text)
    .replace(/^@/, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const joined = parts.map((p, i) => (i === 0 ? p.charAt(0).toLowerCase() + p.slice(1) : p.charAt(0).toUpperCase() + p.slice(1))).join('');
  return /^[a-z]/.test(joined) ? joined : `field${joined}`;
};

/**
 * Suggested field for one procedure parameter ({ name, type, maxLength, isOutput }):
 * { param, label, kind: 'text'|'number'|'password'|'email'|'phone'|'combo'|'check'|'date', required, maxLength, include }.
 * Output parameters and audit parameters (UserId, CreatedBy...) start excluded.
 */
export function suggestField(p) {
  const param = String(p.name || '').replace(/^@/, '');
  const type = String(p.type || '').toLowerCase();
  const field = { param, label: labelFor(param), kind: 'text', required: true, include: !p.isOutput && !AUDIT.test(param) };
  if (TEXT.includes(type)) {
    if (/pass(word)?$|pwd$/i.test(param)) field.kind = 'password';
    else if (/e-?mail/i.test(param)) field.kind = 'email';
    else if (/phone|mobile/i.test(param)) field.kind = 'phone';
    const chars = Number(p.maxLength);
    if (Number.isFinite(chars) && chars > 0) field.maxLength = Math.min(chars, 4000);
  } else if (INTEGER.includes(type)) field.kind = /(ID|Id)$/.test(param) && param.length > 2 ? 'combo' : 'number';
  else if (DECIMAL.includes(type)) field.kind = 'number';
  else if (type === 'bit') {
    field.kind = 'check';
    field.required = false;
  } else if (DATES.includes(type)) field.kind = 'date';
  return field;
}

const TYPE_OF_KIND = {
  text: 'TextBox',
  number: 'TextBox',
  password: 'TextBox',
  email: 'TextBox',
  phone: 'TextBox',
  combo: 'Dropdown',
  check: 'Checkbox',
  date: 'DatePicker',
};
const SUFFIX = { TextBox: 'Box', Dropdown: 'Box', Checkbox: 'Check', DatePicker: 'Date', Container: '', Button: 'Button' };

/** Component types a set of fields needs (to check they are published). */
export const typesNeeded = (fields) => [...new Set(['Container', 'Button', ...fields.filter((f) => f.include).map((f) => TYPE_OF_KIND[f.kind] || 'TextBox')])];

/** The wished name if it is valid and free, else a valid one close to it (rules: shared/componentNameRules). */
function freeName(design, base) {
  return freeComponentName(base, allNodes(design).map((x) => x.node.name));
}

function propsFor(field) {
  const props = { label: field.label, required: Boolean(field.required) };
  switch (field.kind) {
    case 'number':
      return { ...props, inputType: 'number', placeholder: `Enter ${field.label.toLowerCase()}` };
    case 'password':
    case 'email':
    case 'phone':
      return { ...props, inputType: field.kind, placeholder: `Enter ${field.label.toLowerCase()}`, ...(field.maxLength ? { maxLength: field.maxLength } : {}) };
    case 'combo':
      return { ...props, placeholder: `Select ${field.label.toLowerCase()}` };
    case 'check':
      // The label names the field (and its validation message); the box itself reads "Yes".
      return { label: field.label, text: 'Yes', required: Boolean(field.required) };
    case 'date':
      return props;
    default:
      return { ...props, inputType: 'text', placeholder: `Enter ${field.label.toLowerCase()}`, ...(field.maxLength ? { maxLength: field.maxLength } : {}) };
  }
}

/**
 * Builds the form. options: { operationId, title, fields (from suggestField, edited), masters ({ type: ComponentID }),
 * saveText ('Save'), resetAfterSave (true) }. Returns { design, containerId, buttonId, dataSourceId, workflowId }.
 */
export function buildFormFromProcedure(design, options) {
  const { operationId, title = 'Form', fields = [], masters = {}, saveText = 'Save', resetAfterSave = true } = options;
  if (!operationId) throw new Error('Choose a stored procedure.');
  const chosen = fields.filter((f) => f.include);
  if (!chosen.length) throw new Error('Include at least one parameter.');
  const missing = typesNeeded(fields).filter((t) => !masters[t]);
  if (missing.length) throw new Error(`Not published as master components: ${missing.join(', ')}. Ask the Admin to publish them.`);

  const make = (d, type, name, props) => {
    const node = createNode(d, type);
    node.name = freeName(d, name);
    node.props = { ...node.props, ...props };
    node.masterComponentId = masters[type];
    return node;
  };

  let d = design;
  const box = make(d, 'Container', `${camel(title)}Form`, {});
  d = insertNode(d, ROOT, (d.components || []).length, box);
  const ref = { parentId: box.id, slot: null };
  const inputs = [];
  chosen.forEach((f, i) => {
    const type = TYPE_OF_KIND[f.kind] || 'TextBox';
    const node = make(d, type, `${camel(f.param)}${SUFFIX[type] || ''}`, propsFor(f));
    d = insertNode(d, ref, i, node);
    inputs.push({ param: f.param, from: { type: 'component', id: node.id, property: 'value' } });
  });
  const button = make(d, 'Button', `${camel(saveText)}Button`, { text: saveText, variant: 'primary', fullWidth: true });
  d = insertNode(d, ref, chosen.length, button);

  const ds = { ...createDataSource(d, 'gateway'), operationId, inputs, outputs: [], loadOn: 'manual' };
  d = { ...d, dataSources: [...(d.dataSources || []), ds] };
  const wf = createWorkflow(d, `${saveText} ${title}`.trim());
  const withChain = insertSpCallTemplate(wf.design, wf.workflowId, null, 'next', {
    dataSourceId: ds.id,
    container: box.id,
    resetForm: resetAfterSave,
    checkStep: true,
  });
  d = bindEvent(withChain.design, button.id, 'onPress', wf.workflowId);
  return { design: d, containerId: box.id, buttonId: button.id, dataSourceId: ds.id, workflowId: wf.workflowId };
}
