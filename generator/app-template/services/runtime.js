/**
 * Runtime helpers shared by generated screens, data sources and event handlers.
 */

/** Reads a dotted path such as "row.OrderID" from an object. */
export function getPath(source, path) {
  if (source == null || !path) return undefined;
  return path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), source);
}

/** Evaluates a simple JSON path: "$", "$.items", "$.totals.open", "$.items[0].name". */
export function jsonPath(source, path) {
  if (!path || path === '$') return source;
  const tokens = path.replace(/^\$/, '').match(/\.[A-Za-z_]\w*|\[\d+\]/g) || [];
  return tokens.reduce((value, token) => {
    if (value == null) return undefined;
    return token.startsWith('[') ? value[Number(token.slice(1, -1))] : value[token.slice(1)];
  }, source);
}

/**
 * Picks one output of a gateway response (FR-BND-003): result set `resultSet`; with `jsonColumn`, the JSON text
 * in that column of the first row is parsed first; then `path` applies ("$" = the rows, "$[0].OrderNo", "$.totals.open").
 * Used by generated data sources and by the Studio's live data preview, so both map data identically.
 */
export function gatewayOutput(response, { resultSet = 0, jsonColumn, path = '$' } = {}) {
  const set = response && Array.isArray(response.resultSets) ? response.resultSets[resultSet] : undefined;
  const rows = set && Array.isArray(set.rows) ? set.rows : [];
  if (!jsonColumn) return jsonPath(rows, path);
  const raw = rows.length ? rows[0][jsonColumn] : undefined;
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = undefined;
    }
  }
  return jsonPath(parsed, path);
}

/** Converts route parameters (always strings) to the types declared on the screen. */
export function normalizeParams(raw, spec) {
  const result = {};
  Object.entries(spec).forEach(([name, type]) => {
    const value = raw ? raw[name] : undefined;
    const text = Array.isArray(value) ? value[0] : value;
    if (text === undefined || text === null || text === '') result[name] = null;
    else if (type === 'number') result[name] = Number.isNaN(Number(text)) ? null : Number(text);
    else if (type === 'boolean') result[name] = text === 'true' || text === '1';
    else result[name] = String(text);
  });
  return result;
}

/** Validate incoming navigation parameters before executing screen load actions. */
export function validateRouteParams(params, definitions = []) {
  const errors = [];
  for (const definition of definitions) {
    const value = params[definition.name];
    if (definition.required && (value === null || value === undefined || value === '')) {
      errors.push(`Required parameter "${definition.name}" is missing or invalid.`);
    }
  }
  return errors;
}

/** Route parameter values must be strings. */
export function toRouteParam(value) {
  return value === null || value === undefined ? '' : String(value);
}

/** Style keys that belong on Text elements; everything else styles the component's outer View. */
const TEXT_STYLE_KEYS = ['color', 'fontSize', 'fontWeight', 'textAlign'];

/**
 * Splits a design `style` object (Design JSON 1.1) into the outer container style and the text style.
 * Every reusable component calls this, so style editing works the same way everywhere.
 */
export function splitStyle(style) {
  const container = {};
  const text = {};
  let placeholderColor;
  Object.entries(style || {}).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    // Not a React Native style: inputs pass it to placeholderTextColor (Increment 77).
    if (key === 'placeholderColor') placeholderColor = value;
    else (TEXT_STYLE_KEYS.includes(key) ? text : container)[key] = value;
  });
  return { container, text, placeholderColor };
}

/**
 * Normalizes option sources for Dropdown / CascadingDropdown / ListBox.
 * Accepts { source: 'static', items } or a plain array (bound data), returns [{ value, label, parentValue, raw }].
 */
export function normalizeItems(source, valueField = 'value', displayField = 'label') {
  const items = Array.isArray(source) ? source : source && Array.isArray(source.items) ? source.items : [];
  return items.map((raw) => ({
    value: raw[valueField] ?? raw.value,
    label: String(raw[displayField] ?? raw.label ?? raw[valueField] ?? ''),
    parentValue: raw.parentValue,
    raw,
  }));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

/** Formats a date with tokens yyyy, MMM, MM, dd, HH, mm (default dd-MMM-yyyy). */
export function formatDate(value, pattern = 'dd-MMM-yyyy') {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value ?? '');
  return pattern
    .replace('yyyy', String(date.getFullYear()))
    .replace('MMM', MONTHS[date.getMonth()])
    .replace('MM', pad(date.getMonth() + 1))
    .replace('dd', pad(date.getDate()))
    .replace('HH', pad(date.getHours()))
    .replace('mm', pad(date.getMinutes()));
}

/** Display formatting for grid cells and display fields. */
export function formatValue(value, type = 'text', format) {
  if (value === null || value === undefined) return '';
  switch (type) {
    case 'date':
      return formatDate(value, format);
    case 'number':
      return Number.isFinite(Number(value)) ? Number(value).toLocaleString() : String(value);
    case 'currency':
      return Number.isFinite(Number(value)) ? Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(value);
    case 'boolean':
      return value ? 'Yes' : 'No';
    default:
      return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
}

/**
 * Date Picker values are ISO text, so they compare, validate and travel the same everywhere:
 * date "2026-10-23", time "14:30", datetime "2026-10-23T14:30".
 */
export function toDateValue(date, mode = 'date') {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (mode === 'time') return time;
  if (mode === 'datetime') return `${day}T${time}`;
  return day;
}

/** Parses a Date Picker value (see toDateValue) into a local Date, or null. */
export function parseDateValue(value, mode = 'date') {
  if (typeof value !== 'string' || !value) return null;
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const t = /(?:^|T)(\d{2}):(\d{2})/.exec(value);
  const now = new Date();
  const date = new Date(
    d ? Number(d[1]) : now.getFullYear(),
    d ? Number(d[2]) - 1 : now.getMonth(),
    d ? Number(d[3]) : now.getDate(),
    t ? Number(t[1]) : 0,
    t ? Number(t[2]) : 0,
  );
  if (mode !== 'time' && !d) return null;
  if (mode === 'time' && !t) return null;
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Starting value of a Date Picker: today (or now) when its default is "today", otherwise empty. */
export function initialDateValue(props) {
  return props && props.defaultValue === 'today' ? toDateValue(new Date(), props.mode || 'date') : null;
}

/** Text shown in a Date Picker field. Time uses HH:mm; date-time appends it to the date format. */
export function displayDateValue(value, mode = 'date', format = 'dd-MMM-yyyy') {
  const date = parseDateValue(value, mode);
  if (!date) return '';
  if (mode === 'time') return formatDate(date, 'HH:mm');
  if (mode === 'datetime') return `${formatDate(date, format || 'dd-MMM-yyyy')} ${formatDate(date, 'HH:mm')}`;
  return formatDate(date, format || 'dd-MMM-yyyy');
}
