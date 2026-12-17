/**
 * How a screen design becomes a running screen: component wiring and initial state. Shared by the
 * generator (which writes these rules into generated code) and the Studio's browser preview (which
 * applies them at run time), so both behave the same (AC-WF-001). Not copied into generated apps.
 * Dependency-free so the CommonJS generator can load it (src/shared/templateModule.js).
 */

/** Generator support for component events: event name -> React Native prop name (null: handled with the value). */
export const EVENT_PROPS = {
  Workflow: { onItemPress: 'onItemPress' },
  DataGrid: { onRowSelect: 'onRowSelect', onRowAction: 'onRowAction', onCellChange: 'onCellChange', onSave: 'onSave', onLoad: 'onLoad' },
  DatePicker: { onChange: null },
  FileUpload: { onUploaded: 'onUploaded', onError: 'onError' },
  Button: { onPress: 'onPress' },
  EventCalendar: { onChange: null, onEventPress: 'onEventPress' },
  Rating: { onChange: null },
  OTPInput: { onChange: null, onComplete: 'onComplete' },
  Accept: { onPress: 'onPress' },
  Reject: { onPress: 'onPress' },
  ApprovalAction: { onAccept: 'onAccept', onReject: 'onReject' },
  DisplayField: { onPress: 'onPress' },
  TextBox: { onChange: null, onFocus: 'onFocus', onBlur: 'onBlur' },
  Dropdown: { onChange: null },
  CascadingDropdown: { onChange: null },
  ListBox: { onChange: null, onItemPress: 'onItemPress' },
  Tabs: { onTabChange: null },
  // CR-002 components
  Text: { onPress: 'onPress' },
  Checkbox: { onChange: null },
  RadioGroup: { onChange: null },
  Switch: { onChange: null },
  SearchBox: { onChange: null, onSearch: 'onSearch' },
  Image: { onPress: 'onPress' },
  Icon: { onPress: 'onPress' },
  MetricCard: { onPress: 'onPress' },
  Chart: { onPointPress: 'onPointPress' },
  Modal: { onClose: null },
  // Increment 74 components
  CardList: { onItemPress: 'onItemPress' },
  SignaturePad: { onChange: null },
  NumberInput: { onChange: null, onBlur: 'onBlur' },
  ChipSelect: { onChange: null },
  Accordion: { onToggle: 'onToggle' },
  StepWizard: { onStepChange: null, onFinish: 'onFinish' },
  StatusBadge: { onPress: 'onPress' },
  LocationCapture: { onChange: null, onError: 'onError' },
  // Increment 80
  TrackingMap: { onTick: 'onTick' },
  // Increment 88
  SeatMap: { onChange: null },
  Map: { onMarkerPress: 'onMarkerPress', onMapPress: 'onMapPress' },
  // Scanned code: value in the screen state (onChange); onScan gives { value, type } (event.value).
  BarcodeScan: { onChange: null, onScan: 'onScan' },
};

/** Design type -> reusable React Native component that renders it (CascadingDropdown reuses Dropdown). */
// Map -> MapView: a file named Map would hide JavaScript's built-in Map in generated screens.
export const RN_COMPONENT = { CascadingDropdown: 'Dropdown', Text: 'TextBlock', Switch: 'ToggleSwitch', Image: 'ImageView', Modal: 'PopupModal', Map: 'MapView' };

/** Design-only props that configure generation and are not passed to the component. */
export const DESIGN_ONLY_PROPS = {
  CascadingDropdown: ['parentId', 'parentParam', 'clearOnParentChange'],
  Tabs: ['defaultTab'],
  Checkbox: ['defaultValue'],
  Switch: ['defaultValue'],
  RadioGroup: ['defaultValue'],
  DatePicker: ['defaultValue'],
  NumberInput: ['defaultValue'],
};

/** Components whose value is held in the screen state and changed through an onChange-style callback. */
export const VALUE_INPUTS = {
  TextBox: 'onChangeText',
  Dropdown: 'onChange',
  CascadingDropdown: 'onChange',
  ListBox: 'onChange',
  Checkbox: 'onChange',
  Switch: 'onChange',
  RadioGroup: 'onChange',
  SearchBox: 'onChangeText',
  DatePicker: 'onChange',
  EventCalendar: 'onChange',
  Rating: 'onChange',
  OTPInput: 'onChange',
  FileUpload: 'onChange',
  SignaturePad: 'onChange',
  NumberInput: 'onChange',
  ChipSelect: 'onChange',
  LocationCapture: 'onChange',
  SeatMap: 'onChange',
  BarcodeScan: 'onChange',
};

const EXPRESSION_TYPES = ['component', 'variable', 'screenParam', 'eventArg', 'formula', 'script'];
/** Is this a Design JSON value expression (rather than a literal)? */
export const isDesignExpr = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && typeof v.type === 'string' && EXPRESSION_TYPES.includes(v.type);

/** Per-type state the screen owns, with initial values. `gridEdits` is the empty change-tracking state of an editable grid. */
export function baseState(c, gridEdits) {
  const p = c.props || {};
  switch (c.type) {
    case 'TextBox':
      return { value: isDesignExpr(p.defaultValue) ? '' : (p.defaultValue ?? ''), error: null };
    case 'DataGrid':
      // Rows from a formula (Increment 81, e.g. app.cart): rendered live from the formula, not kept in state.
      if (isDesignExpr(p.rows) && p.mode !== 'editable') return { loading: false, error: null };
      return p.mode === 'editable'
        ? { rows: [], loading: false, error: null, ...JSON.parse(JSON.stringify(gridEdits)) }
        : { rows: [], loading: false, error: null };
    case 'DatePicker':
      return { value: null, error: null };
    case 'EventCalendar':
      return { value: p.value || '', error: null };
    case 'OTPInput':
      return { value: '', error: null };
    case 'Rating':
      return { value: Number(p.value) || 0, error: null };
    case 'FileUpload':
      return { value: [], error: null };
    case 'DisplayField':
      return { loading: false, error: null };
    case 'Dropdown':
    case 'CascadingDropdown':
      return { value: null, error: null };
    case 'ListBox':
      return { value: p.selection === 'multiple' ? [] : null, error: null };
    case 'Tabs':
      return { activeTab: p.defaultTab || (Array.isArray(p.tabs) && p.tabs[0] ? p.tabs[0].id : null) };
    case 'Checkbox':
    case 'Switch':
      return { value: p.defaultValue === true, error: null };
    case 'RadioGroup':
      return { value: p.defaultValue === undefined || p.defaultValue === '' || isDesignExpr(p.defaultValue) ? null : p.defaultValue, error: null };
    case 'SearchBox':
      return { value: '' };
    case 'MetricCard':
    case 'Chart':
      return { loading: false, error: null };
    case 'Modal':
      return { open: false };
    case 'SignaturePad':
    case 'LocationCapture':
      return { value: '', error: null };
    case 'NumberInput':
      return { value: typeof p.defaultValue === 'number' ? p.defaultValue : null, error: null };
    case 'ChipSelect':
      return { value: [], error: null };
    case 'SeatMap':
      return { value: '', error: null };
    case 'BarcodeScan':
      return { value: '' };
    case 'StepWizard':
      return { activeStep: Array.isArray(p.steps) && p.steps[0] ? p.steps[0].id : null };
    default:
      return {};
  }
}

/** Every component of a design in document order (children, then slots by name). */
export function screenComponents(design) {
  const list = [];
  const collect = (items) =>
    (items || []).forEach((c) => {
      list.push(c);
      if (c.children) collect(c.children);
      if (c.slots)
        Object.keys(c.slots)
          .sort()
          .forEach((slot) => collect(c.slots[slot]));
    });
  collect(design.components);
  return list;
}

/**
 * The state model of a screen: initial component state (base state, plus every property a data-source output
 * or a Set property step writes), variables, the component name map, editable grids, and which data source
 * fills each component. Returns { components, componentById, state: Map, variables, names, editableGrids, dataSourceByTarget }.
 */
export function screenStateModel(design, gridEdits) {
  const components = screenComponents(design);
  const componentById = new Map(components.map((c) => [c.id, c]));
  const state = new Map(components.map((c) => [c.id, baseState(c, gridEdits)]));
  const addStateKey = (componentId, prop) => {
    const s = state.get(componentId);
    if (s && !(prop in s)) {
      const c = componentById.get(componentId);
      // visible / enabled live in `common` and default to true; everything else starts from its design value.
      const isCommon = prop === 'visible' || prop === 'enabled';
      const literal = isCommon ? (c.common && c.common[prop] !== undefined ? c.common[prop] : true) : c.props?.[prop];
      s[prop] = literal !== undefined && !isDesignExpr(literal) ? literal : prop === 'rows' ? [] : null;
    }
  };
  const dataSourceByTarget = new Map();
  (design.dataSources || []).forEach((d) =>
    (d.outputs || []).forEach((o) => {
      addStateKey(o.target.component, o.target.property);
      if (!dataSourceByTarget.has(o.target.component)) dataSourceByTarget.set(o.target.component, d.id);
    }),
  );
  (design.workflows || []).forEach((w) =>
    (w.nodes || []).forEach((n) => {
      if (n.action === 'SetProperty' && n.args) addStateKey(n.args.component, n.args.property);
    }),
  );
  const variables = Object.fromEntries((design.variables || []).map((v) => [v.id, v.default === undefined ? null : v.default]));
  const names = Object.fromEntries(components.map((c) => [c.name, c.id]).sort(([a], [b]) => a.localeCompare(b)));
  const editableGrids = new Set(components.filter((c) => c.type === 'DataGrid' && c.props && c.props.mode === 'editable').map((c) => c.id));
  return { components, componentById, state, variables, names, editableGrids, dataSourceByTarget };
}

/** Initial store contents ({ components, variables }); components without state are left out. */
export function initialScreenState(model) {
  return {
    components: Object.fromEntries([...model.state.entries()].filter(([, s]) => Object.keys(s).length > 0)),
    variables: { ...model.variables },
  };
}

/** Cascading dropdowns to clear when `parentId`'s value changes (FR-CMP-012 "clear when parent changes"). */
export const cascadeChildren = (components, parentId) =>
  components
    .filter((o) => o.type === 'CascadingDropdown' && o.props && o.props.parentId === parentId && o.props.clearOnParentChange !== false)
    .map((o) => o.id);

/** Date Pickers that start at today (FR-CMP-018 default "today"); they get the date when the screen opens. */
export const todayPickers = (components) => components.filter((c) => c.type === 'DatePicker' && c.props && c.props.defaultValue === 'today');

/** Data sources loaded when the screen opens. */
export const screenLoadSources = (design) => (design.dataSources || []).filter((d) => (d.loadOn || 'screenLoad') === 'screenLoad');
