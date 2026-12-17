/**
 * Field validation for the "Validate" action step (FR-WF-002) and the editable grid (FR-CMP-014).
 *
 * Shared by generated apps, the Studio browser preview and the generator (which embeds the rules),
 * so a form is valid or invalid in exactly the same way everywhere (AC-WF-001). No imports.
 */

/** Component types the Validate step checks. */
export const VALIDATED_TYPES = [
  'TextBox', 'Dropdown', 'CascadingDropdown', 'ListBox', 'DatePicker', 'FileUpload', 'Checkbox', 'RadioGroup', 'DataGrid',
  'NumberInput', 'ChipSelect', 'SignaturePad', 'LocationCapture', 'SeatMap',
];

const RULE_KEYS = ['required', 'minLength', 'maxLength', 'pattern', 'min', 'max', 'inputType', 'minSelections', 'maxSelections', 'mode', 'maxFiles', 'matchField'];
const COLUMN_RULE_KEYS = ['required', 'min', 'max', 'maxLength', 'pattern'];

const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
const isNum = (v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
const pad = (n) => String(n).padStart(2, '0');

/** "today" in a min/max rule means the current local date. */
function resolveBound(bound) {
  if (bound !== 'today') return bound;
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function matchesPattern(pattern, text) {
  try {
    return new RegExp(`^(?:${pattern})$`).test(text);
  } catch {
    return true; // an invalid pattern is reported when the design is saved
  }
}

/**
 * Validation rules of a screen, from its design: [{ id, name, type, label, ancestors, visible, rules, message, columns?, rowKey? }].
 * `ancestors` lists the ids of every component the field sits in, so "Validate a container" can select its fields.
 */
export function fieldRules(design) {
  const out = [];
  const visit = (list, ancestors) =>
    (Array.isArray(list) ? list : []).forEach((c) => {
      if (!c || typeof c !== 'object') return;
      const p = c.props || {};
      if (VALIDATED_TYPES.includes(c.type) && !(c.type === 'DataGrid' && p.mode !== 'editable')) {
        const rules = {};
        RULE_KEYS.forEach((k) => {
          const v = p[k];
          if (v !== undefined && v !== null && v !== '' && v !== false && typeof v !== 'object') rules[k] = v;
        });
        const entry = {
          id: c.id,
          name: c.name,
          type: c.type,
          label: typeof p.label === 'string' && p.label ? p.label : c.name,
          ancestors,
          visible: !(c.common && c.common.visible === false),
          rules,
        };
        // validationMessage: any rule (kept for existing designs); requiredMessage: only when the field is empty.
        if (typeof p.validationMessage === 'string' && p.validationMessage) entry.message = p.validationMessage;
        if (typeof p.requiredMessage === 'string' && p.requiredMessage) entry.requiredMessage = p.requiredMessage;
        if (c.type === 'DataGrid') {
          entry.rowKey = typeof p.rowKey === 'string' && p.rowKey ? p.rowKey : null;
          entry.columns = (Array.isArray(p.columns) ? p.columns : [])
            .filter((col) => col && col.editable)
            .map((col) => {
              const r = { field: col.field, header: col.header || col.field, type: col.type || 'text' };
              COLUMN_RULE_KEYS.forEach((k) => {
                if (col[k] !== undefined && col[k] !== null && col[k] !== '' && col[k] !== false) r[k] = col[k];
              });
              return r;
            });
        }
        out.push(entry);
      }
      const inner = [...ancestors, c.id];
      if (Array.isArray(c.children)) visit(c.children, inner);
      // A Step Wizard step is selectable on its own ("<wizardId>#<stepId>") so Next checks only that step.
      if (c.slots && typeof c.slots === 'object')
        Object.keys(c.slots)
          .sort()
          .forEach((slot) => visit(c.slots[slot], c.type === 'StepWizard' ? [...inner, `${c.id}#${slot}`] : inner));
    });
  visit(design && design.components, []);
  return out;
}

/** Message for one field value, or null when valid. */
export function validateValue(entry, value) {
  const r = entry.rules || {};
  const label = entry.label;
  const fail = (text) => entry.message || text;
  const empty = (text) => entry.requiredMessage || entry.message || text;
  switch (entry.type) {
    case 'Checkbox':
      return r.required && value !== true ? empty(`${label} must be ticked.`) : null;
    case 'SeatMap': {
      // Value is "C5,C6" (seat codes as text).
      const seats = String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      if (r.required && seats.length === 0) return empty(`${label} is required.`);
      if (r.maxSelections && seats.length > r.maxSelections) return fail(`Select at most ${r.maxSelections} seats.`);
      return null;
    }
    case 'ListBox':
    case 'ChipSelect': {
      const list = Array.isArray(value) ? value : isBlank(value) ? [] : [value];
      if (r.required && list.length === 0) return empty(`${label} is required.`);
      if (r.minSelections && list.length > 0 && list.length < r.minSelections) return fail(`Select at least ${r.minSelections}.`);
      if (r.maxSelections && list.length > r.maxSelections) return fail(`Select at most ${r.maxSelections}.`);
      return null;
    }
    case 'FileUpload': {
      const files = Array.isArray(value) ? value : isBlank(value) ? [] : [value];
      if (r.required && files.length === 0) return empty(`${label} is required.`);
      if (r.maxFiles && files.length > r.maxFiles) return fail(`At most ${r.maxFiles} file${r.maxFiles === 1 ? '' : 's'}.`);
      if (files.some((f) => f && f.status === 'error')) return fail(`${label}: a file did not upload.`);
      if (files.some((f) => f && f.status === 'uploading')) return fail(`${label}: wait for the upload to finish.`);
      return null;
    }
    case 'DatePicker': {
      if (isBlank(value)) return r.required ? empty(`${label} is required.`) : null;
      const text = String(value);
      const min = resolveBound(r.min);
      const max = resolveBound(r.max);
      // ISO text ("2026-10-23", "14:30", "2026-10-23T14:30") compares correctly as text.
      if (min && text < String(min)) return fail(`${label} cannot be before ${min}.`);
      if (max && text > String(max)) return fail(`${label} cannot be after ${max}.`);
      return null;
    }
    case 'NumberInput': {
      if (isBlank(value)) return r.required ? empty(`${label} is required.`) : null;
      if (!isNum(value)) return fail(`${label} must be a number.`);
      if (r.min !== undefined && Number(value) < Number(r.min)) return fail(`${label} must be at least ${r.min}.`);
      if (r.max !== undefined && Number(value) > Number(r.max)) return fail(`${label} must be at most ${r.max}.`);
      return null;
    }
    case 'SignaturePad':
      return r.required && isBlank(value) ? empty(`${label} is required. Please sign.`) : null;
    case 'LocationCapture':
      return r.required && isBlank(value) ? empty(`${label} is required. Tap the button to capture it.`) : null;
    case 'TextBox': {
      if (isBlank(value)) return r.required ? empty(`${label} is required.`) : null;
      const text = String(value);
      if (r.inputType === 'number' && !isNum(text)) return fail(`${label} must be a number.`);
      if (r.inputType === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return fail(`${label} must be an email address.`);
      if (r.minLength && text.length < r.minLength) return fail(`${label} needs at least ${r.minLength} characters.`);
      if (r.maxLength && text.length > r.maxLength) return fail(`${label} can have at most ${r.maxLength} characters.`);
      if (r.pattern && !matchesPattern(r.pattern, text)) return fail(`${label} is not in the expected format.`);
      if ((r.min !== undefined || r.max !== undefined) && isNum(text)) {
        if (r.min !== undefined && Number(text) < Number(r.min)) return fail(`${label} must be at least ${r.min}.`);
        if (r.max !== undefined && Number(text) > Number(r.max)) return fail(`${label} must be at most ${r.max}.`);
      }
      return null;
    }
    default:
      return r.required && isBlank(value) ? empty(`${label} is required.`) : null;
  }
}

/** Message for one editable-grid cell, or null. */
export function validateCell(column, value) {
  const name = column.header;
  if (isBlank(value)) return column.required ? `${name} is required.` : null;
  const text = String(value);
  if ((column.type === 'number' || column.type === 'currency') && !isNum(text)) return `${name} must be a number.`;
  if (column.type === 'date' && !/^\d{4}-\d{2}-\d{2}/.test(text)) return `${name} must be a date (yyyy-MM-dd).`;
  if (column.maxLength && text.length > column.maxLength) return `${name} can have at most ${column.maxLength} characters.`;
  if (column.pattern && !matchesPattern(column.pattern, text)) return `${name} is not in the expected format.`;
  if (column.min !== undefined && isNum(text) && Number(text) < Number(column.min)) return `${name} must be at least ${column.min}.`;
  if (column.max !== undefined && isNum(text) && Number(text) > Number(column.max)) return `${name} must be at most ${column.max}.`;
  return null;
}

/**
 * Validates the fields inside `containerId` (or the whole screen when it is empty).
 * read(id, property) returns a component's current value; hidden fields are skipped.
 * Returns { valid, fieldErrors: { id: message|null }, cellErrors: { gridId: { rowKey: { field: message } } } }.
 */
export function validateFields(rules, containerId, read) {
  const fieldErrors = {};
  const cellErrors = {};
  let valid = true;
  rules
    .filter((entry) => !containerId || entry.id === containerId || entry.ancestors.includes(containerId))
    .forEach((entry) => {
      const visible = read(entry.id, 'visible');
      if (visible === false || (visible === undefined && entry.visible === false)) {
        fieldErrors[entry.id] = null;
        return;
      }
      if (entry.type === 'DataGrid') {
        const changes = read(entry.id, 'changes') || {};
        const keys = read(entry.id, 'changeKeys') || {};
        const errors = {};
        const rows = [
          ...(changes.added || []).map((row, i) => [(keys.added || [])[i], row]),
          ...(changes.modified || []).map((row, i) => [(keys.modified || [])[i], row]),
        ];
        rows.forEach(([key, row]) => {
          entry.columns.forEach((col) => {
            const message = validateCell(col, row[col.field]);
            if (message) {
              errors[key] = { ...(errors[key] || {}), [col.field]: message };
              valid = false;
            }
          });
        });
        cellErrors[entry.id] = errors;
        return;
      }
      const value = read(entry.id, 'value');
      let message = validateValue(entry, value);
      // "Must match field" (e.g. Confirm password): checked once the field itself is valid.
      if (!message && entry.rules && entry.rules.matchField && !isBlank(value)) {
        const other = rules.find((x) => x.id === entry.rules.matchField);
        if (String(value) !== String(read(entry.rules.matchField, 'value') ?? ''))
          message = entry.message || `${entry.label} must match ${other ? other.label : 'the other field'}.`;
      }
      fieldErrors[entry.id] = message;
      if (message) valid = false;
    });
  return { valid, fieldErrors, cellErrors };
}

/** Empty value per field type, used by the Reset form step. */
const EMPTY_VALUE = { TextBox: '', Checkbox: false, ListBox: [], FileUpload: [], ChipSelect: [], SignaturePad: '', LocationCapture: '', SeatMap: '' };

/**
 * Values that clear the fields inside `containerId` (or the whole screen when empty), with their messages:
 * [{ id, value }]. Editable grids are left alone (their rows come from a data source).
 */
export function resetTargets(rules, containerId) {
  return rules
    .filter((entry) => entry.type !== 'DataGrid')
    .filter((entry) => !containerId || entry.id === containerId || entry.ancestors.includes(containerId))
    .map((entry) => ({ id: entry.id, value: Object.prototype.hasOwnProperty.call(EMPTY_VALUE, entry.type) ? EMPTY_VALUE[entry.type] : null }));
}


/** Metadata for all screen components, including display-only and data-bound controls. */
export function clearableComponents(design) {
  const result = [];
  const visit = (nodes, ancestors = []) => (nodes || []).forEach((node) => {
    if (!node?.id) return;
    result.push({ id: node.id, type: node.type, ancestors, defaults: node.props || {} });
    visit(node.children, [...ancestors, node.id]);
  });
  visit(design.components);
  return result;
}

const CLEAR_PROPERTIES = {
  TextBox: { value: '' }, SearchBox: { value: '' }, Dropdown: { value: null }, CascadingDropdown: { value: null },
  ListBox: { value: [] }, DatePicker: { value: null }, FileUpload: { value: [] },
  Checkbox: { value: false }, Switch: { value: false }, RadioGroup: { value: null },
  DataGrid: { rows: [], changes: { added: [], modified: [], deleted: [] }, cellErrors: {} },
  Workflow: { rows: [] }, Chart: { data: [] }, DisplayField: { value: null },
  MetricCard: { value: null }, ProgressBar: { value: 0 }, Image: { source: null },
  NumberInput: { value: null }, ChipSelect: { value: [] }, SignaturePad: { value: '' }, LocationCapture: { value: '' }, SeatMap: { value: '' }, CardList: { rows: [] },
};
const INPUT_TYPES = new Set(['TextBox', 'SearchBox', 'Dropdown', 'CascadingDropdown', 'ListBox', 'DatePicker', 'FileUpload', 'Checkbox', 'Switch', 'RadioGroup', 'NumberInput', 'ChipSelect', 'SignaturePad', 'LocationCapture', 'SeatMap']);
/** Pure, immutable patches; clearing a dropdown never discards its options. */
export function clearDataPatches(components, { scope = 'screen', container = null, targets = [], mode = 'empty', clearValidation = true } = {}, initial = {}) {
  const ids = new Set(targets);
  return (components || []).filter((c) => {
    if (scope === 'selected') return ids.has(c.id);
    if (scope === 'container') return Boolean(container) && (c.id === container || c.ancestors.includes(container));
    return scope === 'screen';
  }).map((c) => {
    const empty = CLEAR_PROPERTIES[c.type];
    if (!empty) return null;
    const patch = mode === 'initial' || mode === 'default'
      ? Object.fromEntries(Object.keys(empty).map((key) => [key, initial[c.id]?.[key] ?? c.defaults?.[key] ?? empty[key]]))
      : empty;
    const result = { ...patch };
    if (clearValidation) {
      if (INPUT_TYPES.has(c.type)) result.error = null;
      if (c.type === 'DataGrid') result.cellErrors = {};
    }
    return { id: c.id, patch: result };
  }).filter(Boolean);
}
