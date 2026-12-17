'use strict';

/** Open link step: what it opens (services/actions.js linkUrl). */
const LINK_KINDS = ['call', 'whatsapp', 'sms', 'email', 'web', 'map', 'upi'];

/**
 * Design JSON validator - DESIGN_JSON_SPEC.md §7 (FR-DJ-003).
 * Returns { valid, errors: [{ field: <JSON pointer>, message }] }. Never throws for bad input.
 */
const { SUPPORTED_SCHEMA_VERSIONS, LIMITS, ID_PATTERNS, ROUTE_NAME_PATTERN, CAMEL_NAME_PATTERN } = require('../constants');
const { componentNameProblem } = require('../shared/templateModule').loadTemplateModule('shared/componentNameRules.js');
const { customizationFor, customizedPropDefs, customizedEvents } = require('../shared/templateModule').loadTemplateModule('shared/componentCustomization.js');

/** A component's definition with its library customization (added properties and events, list choices) applied. */
function customizedDef(def, customization) {
  if (!customization) return def;
  const propDefs = customizedPropDefs(def.propDefs, customization);
  return { ...def, propDefs, props: propDefs.map((p) => p.key), required: propDefs.filter((p) => p.required).map((p) => p.key), events: customizedEvents(def.events, customization) };
}
const { COMPONENT_TYPES, COMMON_KEYS, COMMON_PROP_DEFS, STYLE_PROPERTIES, WORKFLOW_ACTIONS, VALUE_EXPRESSION_TYPES } = require('./componentRegistry');
const { findSecret } = require('./secretScanner');
const { isIconName } = require('../generator/iconData');
const { loadTemplateModule } = require('../shared/templateModule');

// The formula language is the app runtime's own parser (app-template/services/expression.js).
const { checkFormula, MAX_FORMULA_LENGTH } = loadTemplateModule('expression.js');
const { backgroundErrors } = loadTemplateModule('screenBackground.js');
const { checkPluginCall } = loadTemplateModule('shared/pluginCatalog.js');
const MAX_SCRIPT_LENGTH = 20000;
const MESSAGE_KINDS = ['toast', 'alert'];

/** Compares dotted versions: -1, 0 or 1. */
const compareVersions = (a, b) => {
  const x = String(a).split('.').map(Number);
  const y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  }
  return 0;
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const PARAM_TYPES = ['string', 'number', 'boolean'];
const VARIABLE_TYPES = ['string', 'number', 'boolean', 'object', 'array'];
const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const LOAD_ON = ['screenLoad', 'event', 'manual'];
// Project-approved procedures are referenced by ConnectionID:Schema.Procedure.
// The legacy operation-key format remains valid for existing designs.
const VALID_OPERATION_REF = /^(?:[a-z][a-z0-9._-]{2,99}|[1-9]\d*:[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_][A-Za-z0-9_]*)$/;
const TOP_LEVEL_KEYS = ['schemaVersion', 'screen', 'variables', 'dataSources', 'components', 'workflows', 'meta'];

/**
 * options.appVariables: the project's app variables ([{ name }] or names, Increment 81). When given, app.<name>
 * references and app_<name> variables must be in the list; without it any well-formed name is accepted
 * (the generator always passes the list).
 */
function validateDesign(design, options = {}) {
  const errors = [];
  const err = (field, message) => errors.push({ field, message });

  if (!isObject(design)) {
    err('', 'Design must be a JSON object.');
    return { valid: false, errors };
  }
  if (!SUPPORTED_SCHEMA_VERSIONS.includes(design.schemaVersion)) {
    err('/schemaVersion', `Unsupported schemaVersion "${design.schemaVersion}". Supported: ${SUPPORTED_SCHEMA_VERSIONS.join(', ')}.`);
    return { valid: false, errors };
  }
  Object.keys(design).forEach((k) => {
    if (!TOP_LEVEL_KEYS.includes(k)) err(`/${k}`, `Unknown top-level property "${k}".`);
  });

  // ---------- 1. Collect elements and check ids ----------
  const allIds = new Map(); // id -> pointer
  const claimId = (id, kind, pointer) => {
    if (typeof id !== 'string' || !ID_PATTERNS[kind].test(id)) {
      err(`${pointer}/id`, `Invalid ${kind} id "${id}". Expected pattern ${ID_PATTERNS[kind]}.`);
      return;
    }
    if (allIds.has(id)) err(`${pointer}/id`, `Duplicate id "${id}" (also used at ${allIds.get(id)}).`);
    else allIds.set(id, pointer);
  };

  const variables = new Map();
  const appNames = Array.isArray(options.appVariables) ? new Set(options.appVariables.map((v) => (typeof v === 'string' ? v : v && v.name)).filter(Boolean)) : undefined;
  const isAppVariable = (id) => typeof id === 'string' && /^app_[a-z][A-Za-z0-9]{0,39}$/.test(id) && (appNames ? appNames.has(id.slice(4)) : true);
  const hasVariable = (id) => variables.has(id) || isAppVariable(id);
  const variableMessage = (id) =>
    typeof id === 'string' && id.startsWith('app_') ? `App variable "app.${id.slice(4)}" does not exist (App Settings > App variables).` : `Variable "${id}" does not exist.`;
  const dataSources = new Map();
  const workflows = new Map();
  const components = new Map(); // id -> { node, pointer, depth, parentTypes }
  const componentNames = new Map();

  const arrayAt = (key) => {
    if (design[key] === undefined) return [];
    if (!Array.isArray(design[key])) {
      err(`/${key}`, `"${key}" must be an array.`);
      return [];
    }
    return design[key];
  };

  // ---------- screen ----------
  const screen = design.screen;
  const screenParams = new Set();
  if (!isObject(screen)) {
    err('/screen', 'screen is required.');
  } else {
    if (typeof screen.title !== 'string' || !screen.title.trim()) err('/screen/title', 'Screen title is required.');
    else if (screen.title.length > 100) err('/screen/title', 'Screen title must be 100 characters or fewer.');
    if (typeof screen.routeName !== 'string' || !ROUTE_NAME_PATTERN.test(screen.routeName)) {
      err('/screen/routeName', 'routeName is required: lowercase letters, digits and single hyphens (e.g. "work-orders").');
    } else if (screen.routeName === 'index') {
      err('/screen/routeName', '"index" is reserved.');
    }
    if (screen.isInitial !== undefined && typeof screen.isInitial !== 'boolean') err('/screen/isInitial', 'isInitial must be true or false.');
    // Increment 77: screen appearance - hidden title bar and background (colour, gradient, decoration, image).
    if (screen.hideHeader !== undefined && typeof screen.hideHeader !== 'boolean') err('/screen/hideHeader', 'hideHeader must be true or false.');
    backgroundErrors(screen.background).forEach((e) => err(`/screen/background${e.path}`, e.message));
    // Increment 76: the project's location policy "Selected screens" applies to screens with requiresLocation = true.
    if (screen.requiresLocation !== undefined && typeof screen.requiresLocation !== 'boolean') err('/screen/requiresLocation', 'requiresLocation must be true or false.');
    if (screen.screenId !== undefined && screen.screenId !== null && !Number.isInteger(screen.screenId))
      err('/screen/screenId', 'screenId must be an integer.');
    if (screen.parameters !== undefined) {
      if (!Array.isArray(screen.parameters)) err('/screen/parameters', 'parameters must be an array.');
      else
        screen.parameters.forEach((p, i) => {
          const ptr = `/screen/parameters/${i}`;
          if (!isObject(p) || typeof p.name !== 'string' || !CAMEL_NAME_PATTERN.test(p.name)) err(`${ptr}/name`, 'Parameter name must be camelCase.');
          else if (screenParams.has(p.name)) err(`${ptr}/name`, `Duplicate parameter "${p.name}".`);
          else screenParams.add(p.name);
          if (isObject(p) && !PARAM_TYPES.includes(p.type)) err(`${ptr}/type`, `Parameter type must be one of ${PARAM_TYPES.join(', ')}.`);
          if (isObject(p) && p.required !== undefined && typeof p.required !== 'boolean') err(`${ptr}/required`, 'required must be a boolean.');
        });
    }
  }

  // ---------- variables ----------
  arrayAt('variables').forEach((v, i) => {
    const ptr = `/variables/${i}`;
    if (!isObject(v)) {
      err(ptr, 'Variable must be an object.');
      return;
    }
    claimId(v.id, 'variable', ptr);
    if (!VARIABLE_TYPES.includes(v.type)) err(`${ptr}/type`, `Variable type must be one of ${VARIABLE_TYPES.join(', ')}.`);
    variables.set(v.id, v);
  });

  // ---------- workflows (ids first; graph checked later) ----------
  arrayAt('workflows').forEach((w, i) => {
    const ptr = `/workflows/${i}`;
    if (!isObject(w)) {
      err(ptr, 'Workflow must be an object.');
      return;
    }
    claimId(w.id, 'workflow', ptr);
    if (typeof w.name !== 'string' || !w.name.trim()) err(`${ptr}/name`, 'Workflow name is required.');
    workflows.set(w.id, { w, ptr });
    if (!Array.isArray(w.nodes) || w.nodes.length === 0) err(`${ptr}/nodes`, 'Workflow must have at least one node.');
    else
      w.nodes.forEach((n, j) => {
        if (isObject(n)) claimId(n.id, 'node', `${ptr}/nodes/${j}`);
        else err(`${ptr}/nodes/${j}`, 'Node must be an object.');
      });
  });

  // ---------- components (tree walk) ----------
  let componentCount = 0;
  const walk = (list, pointer, depth, parentTypes) => {
    if (!Array.isArray(list)) {
      err(pointer, 'Must be an array of components.');
      return;
    }
    // Increment 78: Dock (like .NET) - one Fill per screen / container; docking needs the screen or a Container as parent.
    const fills = list.filter((c) => isObject(c) && c.type === 'Container' && c.props && c.props.dock === 'fill');
    if (fills.length > 1) err(pointer, 'Only one Container can be docked as Fill here; set the others to another dock or None.');
    list.forEach((c, i) => {
      const ptr = `${pointer}/${i}`;
      if (!isObject(c)) {
        err(ptr, 'Component must be an object.');
        return;
      }
      const dock = c.type === 'Container' && c.props ? c.props.dock : undefined;
      if (dock && dock !== 'none' && parentTypes.length && parentTypes[parentTypes.length - 1] !== 'Container')
        err(`${ptr}/props/dock`, `Dock works on the screen or inside a Container, not inside ${parentTypes[parentTypes.length - 1]}. Set Dock to None.`);
      componentCount += 1;
      claimId(c.id, 'component', ptr);
      // The generated code uses the name as it is (c.txtMobileNo): letters and digits, unique, not a reserved word.
      const nameProblem = componentNameProblem(c.name);
      if (nameProblem) err(`${ptr}/name`, `Component name "${typeof c.name === 'string' ? c.name : ''}": ${nameProblem}`);
      else if (componentNames.has(c.name)) err(`${ptr}/name`, `Duplicate component name "${c.name}".`);
      else componentNames.set(c.name, ptr);

      const baseDef = COMPONENT_TYPES[c.type];
      if (!baseDef) {
        err(`${ptr}/type`, `Unknown component type "${c.type}".`);
        return;
      }
      // options.customizations: { [masterComponentId]: customization } of the project's component library.
      const def = customizedDef(baseDef, customizationFor(options.customizations, c));
      if (depth > LIMITS.MAX_NESTING_DEPTH) err(ptr, `Nesting deeper than ${LIMITS.MAX_NESTING_DEPTH} levels is not allowed.`);
      if (c.type === 'Tabs' && parentTypes.includes('Tabs')) err(ptr, 'Tabs cannot be nested inside Tabs.');
      if (c.type === 'StepWizard' && parentTypes.includes('StepWizard')) err(ptr, 'A Step Wizard cannot be placed inside another Step Wizard.');
      if (compareVersions(design.schemaVersion, def.since) < 0) err(`${ptr}/type`, `${def.label} requires schemaVersion ${def.since}.`);
      if (def.topLevelOnly && parentTypes.length)
        err(ptr, `${def.label} must be placed at the top level of the screen, not inside ${parentTypes[parentTypes.length - 1]}.`);
      components.set(c.id, { node: c, pointer: ptr });

      if (!isObject(c.props)) err(`${ptr}/props`, 'props is required (use {} when empty).');
      else {
        Object.keys(c.props).forEach((k) => {
          if (!def.props.includes(k)) err(`${ptr}/props/${k}`, `Property "${k}" is not allowed on ${c.type}.`);
        });
        def.required.forEach((k) => {
          if (c.props[k] === undefined || c.props[k] === null) err(`${ptr}/props/${k}`, `${c.type} requires "${k}".`);
        });
        validatePropValues(c.props, def.propDefs, `${ptr}/props`, err);
        validateTypeSpecificProps(c, ptr, err);
      }
      if (c.style !== undefined) {
        if (design.schemaVersion === '1.0') err(`${ptr}/style`, 'style requires schemaVersion 1.1.');
        else validateStyle(c.style, def, `${ptr}/style`, err);
      }
      if (c.common !== undefined) {
        if (!isObject(c.common)) err(`${ptr}/common`, 'common must be an object.');
        else {
          Object.keys(c.common).forEach((k) => {
            if (!COMMON_KEYS.includes(k)) err(`${ptr}/common/${k}`, `Unknown common property "${k}".`);
          });
          validatePropValues(c.common, COMMON_PROP_DEFS, `${ptr}/common`, err);
        }
      }
      if (c.events !== undefined) {
        if (!isObject(c.events)) err(`${ptr}/events`, 'events must be an object.');
        else
          Object.keys(c.events).forEach((k) => {
            if (!def.events.includes(k)) err(`${ptr}/events/${k}`, `Event "${k}" is not supported by ${c.type}.`);
          });
      }

      // placement
      if (def.container === 'children') {
        if (c.slots !== undefined) err(`${ptr}/slots`, `${c.type} uses "children", not "slots".`);
        if (c.children !== undefined) walk(c.children, `${ptr}/children`, depth + 1, [...parentTypes, c.type]);
      } else if (def.container === 'slots') {
        if (c.children !== undefined) err(`${ptr}/children`, `${c.type} uses "slots", not "children".`);
        const allowed = slotNamesFor(c);
        if (c.slots !== undefined) {
          if (!isObject(c.slots)) err(`${ptr}/slots`, 'slots must be an object.');
          else
            Object.keys(c.slots).forEach((slot) => {
              if (!allowed.includes(slot))
                err(`${ptr}/slots/${slot}`, `Slot "${slot}" is not valid for this ${c.type}. Allowed: ${allowed.join(', ') || 'none'}.`);
              else walk(c.slots[slot], `${ptr}/slots/${slot}`, depth + 1, [...parentTypes, c.type]);
            });
        }
      } else {
        if (c.children !== undefined) err(`${ptr}/children`, `${c.type} cannot contain components.`);
        if (c.slots !== undefined) err(`${ptr}/slots`, `${c.type} cannot contain components.`);
      }
    });
  };
  walk(design.components === undefined ? [] : design.components, '/components', 1, []);
  if (componentCount > LIMITS.MAX_COMPONENTS_PER_SCREEN)
    err('/components', `A screen can contain at most ${LIMITS.MAX_COMPONENTS_PER_SCREEN} components (found ${componentCount}).`);

  // ---------- references ----------
  const checkExpr = (value, ptr) => {
    if (!isObject(value) || typeof value.type !== 'string' || !VALUE_EXPRESSION_TYPES.includes(value.type)) return; // literal
    if (value.type === 'component') {
      if (!components.has(value.id)) err(`${ptr}/id`, `Component "${value.id}" does not exist in this screen.`);
      if (typeof value.property !== 'string' || !value.property) err(`${ptr}/property`, 'property is required.');
    } else if (value.type === 'variable') {
      if (!hasVariable(value.id)) err(`${ptr}/id`, variableMessage(value.id));
    } else if (value.type === 'screenParam') {
      if (!screenParams.has(value.name)) err(`${ptr}/name`, `Screen parameter "${value.name}" is not declared in screen.parameters.`);
    } else if (value.type === 'eventArg') {
      if (typeof value.path !== 'string' || !/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(value.path))
        err(`${ptr}/path`, 'eventArg path must be dotted identifiers, e.g. "row.OrderID".');
    } else if (value.type === 'response') {
      if (typeof value.path !== 'string' || !/^\$(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/.test(value.path))
        err(`${ptr}/path`, 'Response path must be a simple JSON path, e.g. $.resultSets[0].rows[0].MsgDesc.');
    } else if (value.type === 'formula') {
      if (typeof value.expr !== 'string') err(`${ptr}/expr`, 'formula expr is required.');
      else checkFormula(value.expr, formulaNames()).forEach((m) => err(`${ptr}/expr`, m));
    } else if (value.type === 'script') {
      err(ptr, 'Script values are not supported; use a formula, or a Custom JavaScript step that sets the value.');
    }
  };
  let knownNames = null;
  const formulaNames = () => {
    if (!knownNames)
      knownNames = {
        components: new Set([...components.values()].map((c) => c.node.name).filter(Boolean)),
        variables: new Set([...variables.keys()].filter((id) => typeof id === 'string').map((id) => id.replace(/^var_/, ''))),
        params: screenParams,
        appVariables: appNames,
      };
    return knownNames;
  };
  const checkWorkflowRef = (ref, ptr) => {
    if (ref === null || ref === undefined) return;
    if (!workflows.has(ref)) err(ptr, `Workflow "${ref}" does not exist.`);
  };

  if (isObject(screen) && isObject(screen.events)) {
    Object.entries(screen.events).forEach(([k, v]) => {
      if (!['onLoad', 'onFocus', 'onRefresh', 'onLeave'].includes(k)) err(`/screen/events/${k}`, `Unknown screen event "${k}".`);
      checkWorkflowRef(v, `/screen/events/${k}`);
    });
  }

  // Rows from a formula (Increment 81): the list shows the formula, so nothing else may fill it.
  const formulaRows = new Map(
    [...components.values()]
      .filter(({ node }) => ['CardList', 'DataGrid'].includes(node.type) && isObject(node.props) && isExprValue(node.props.rows))
      .map(({ node, pointer }) => [node.id, pointer]),
  );
  formulaRows.forEach((pointer, id) => {
    const node = components.get(id).node;
    if (node.type === 'DataGrid' && node.props.mode === 'editable')
      err(`${pointer}/props/rows`, 'An editable Data Grid gets its rows from a data source; remove "Rows from formula".');
  });
  (Array.isArray(design.dataSources) ? design.dataSources : []).forEach((d, i) =>
    (isObject(d) && Array.isArray(d.outputs) ? d.outputs : []).forEach((o, j) => {
      if (o && isObject(o.target) && o.target.property === 'rows' && formulaRows.has(o.target.component))
        err(`/dataSources/${i}/outputs/${j}/target`, 'This list shows "Rows from formula"; a data source cannot fill it too.');
    }),
  );
  (Array.isArray(design.workflows) ? design.workflows : []).forEach((w, i) =>
    (isObject(w) && Array.isArray(w.nodes) ? w.nodes : []).forEach((n, j) => {
      if (n && n.action === 'SetProperty' && isObject(n.args) && n.args.property === 'rows' && formulaRows.has(n.args.component))
        err(`/workflows/${i}/nodes/${j}/args/property`, 'This list shows "Rows from formula"; change the variable instead of setting its rows.');
    }),
  );

  components.forEach(({ node, pointer }) => {
    if (isObject(node.events)) Object.entries(node.events).forEach(([k, v]) => checkWorkflowRef(v, `${pointer}/events/${k}`));
    if (isObject(node.props)) Object.entries(node.props).forEach(([k, v]) => checkExpr(v, `${pointer}/props/${k}`));
    if (isObject(node.common)) ['visible', 'enabled'].forEach((k) => checkExpr(node.common[k], `${pointer}/common/${k}`));
    if (node.type === 'CascadingDropdown' && isObject(node.props) && node.props.parentId) {
      const parent = components.get(node.props.parentId);
      if (!parent || !['Dropdown', 'CascadingDropdown'].includes(parent.node.type))
        err(`${pointer}/props/parentId`, 'parentId must reference a Dropdown or CascadingDropdown in this screen.');
    }
    if (node.type === 'TextBox' && isObject(node.props) && node.props.matchField) {
      const other = components.get(node.props.matchField);
      if (!other || other.node.type !== 'TextBox' || other.node.id === node.id)
        err(`${pointer}/props/matchField`, '"Must match field" must reference another Text Box in this screen.');
    }
  });

  arrayAt('dataSources').forEach((d, i) => {
    const ptr = `/dataSources/${i}`;
    if (!isObject(d)) {
      err(ptr, 'Data source must be an object.');
      return;
    }
    claimId(d.id, 'dataSource', ptr);
    dataSources.set(d.id, d);
    if (d.kind === 'rest') {
      if (!HTTP_METHODS.includes(d.method)) err(`${ptr}/method`, `method must be one of ${HTTP_METHODS.join(', ')}.`);
      if (typeof d.path !== 'string' || !d.path.startsWith('/')) err(`${ptr}/path`, 'path must be relative to the project API base URL and start with "/".');
      else if (/^\/\//.test(d.path) || /:\/\//.test(d.path)) err(`${ptr}/path`, 'path must not contain a host; configure base URLs in project settings.');
    } else if (d.kind === 'gateway') {
      // Same rule as the gateway registry's operation identifier (OD-01).
      if (typeof d.operationId !== 'string' || !VALID_OPERATION_REF.test(d.operationId))
        err(`${ptr}/operationId`, 'Select an allowed project stored procedure (ConnectionID:Schema.Procedure) or a legacy registered operation.');
    } else {
      err(`${ptr}/kind`, 'kind must be "rest" or "gateway".');
    }
    if (d.loadOn !== undefined && !LOAD_ON.includes(d.loadOn)) err(`${ptr}/loadOn`, `loadOn must be one of ${LOAD_ON.join(', ')}.`);
    (Array.isArray(d.inputs) ? d.inputs : []).forEach((inp, j) => {
      if (!isObject(inp) || typeof inp.param !== 'string' || !inp.param) err(`${ptr}/inputs/${j}/param`, 'param is required.');
      else checkExpr(inp.from, `${ptr}/inputs/${j}/from`);
    });
    if (d.kind === 'rest' && typeof d.path === 'string') {
      const placeholders = [...d.path.matchAll(/\{([A-Za-z_]\w*)\}/g)].map((m) => m[1]);
      const inputs = new Set((d.inputs || []).map((x) => x && x.param));
      placeholders.forEach((p) => {
        if (!inputs.has(p)) err(`${ptr}/path`, `Path placeholder {${p}} has no matching input.`);
      });
    }
    (Array.isArray(d.outputs) ? d.outputs : []).forEach((out, j) => {
      const optr = `${ptr}/outputs/${j}`;
      if (!isObject(out) || !isObject(out.target)) {
        err(`${optr}/target`, 'target is required.');
        return;
      }
      if (!components.has(out.target.component)) err(`${optr}/target/component`, `Component "${out.target.component}" does not exist.`);
      if (typeof out.target.property !== 'string' || !out.target.property) err(`${optr}/target/property`, 'target.property is required.');
      if (out.path !== undefined && out.path !== '' && !/^\$(\.[A-Za-z_]\w*|\[\d+\])*$/.test(out.path))
        err(`${optr}/path`, 'path must be a simple JSON path such as "$", "$.items", "$[0].OrderNo" or "$.totals.open".');
      if (d.kind === 'gateway') {
        if (!Number.isInteger(out.resultSet) || out.resultSet < 0 || out.resultSet > 19)
          err(`${optr}/resultSet`, 'resultSet must be a result-set index from 0 to 19.');
        if (out.jsonColumn !== undefined && (typeof out.jsonColumn !== 'string' || !/^[A-Za-z_][\w ]{0,127}$/.test(out.jsonColumn)))
          err(`${optr}/jsonColumn`, 'jsonColumn must be a column name.');
      } else if (out.resultSet !== undefined || out.jsonColumn !== undefined) {
        err(`${optr}`, 'resultSet and jsonColumn apply to gateway data sources only.');
      }
    });
  });

  workflows.forEach(({ w, ptr }) =>
    validateWorkflow(w, ptr, { err, checkExpr, variables, hasVariable, variableMessage, dataSources, components, schemaVersion: design.schemaVersion, formulaNames }),
  );

  // ---------- secrets (FR-DJ-005) ----------
  scanStrings(design, '', (pointer, kind) => err(pointer, `Value looks like a ${kind}. Credentials must never be stored in a design.`));

  return { valid: errors.length === 0, errors };
}

const HEX_COLOR = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;
const isExprValue = (v) => isObject(v) && VALUE_EXPRESSION_TYPES.includes(v.type);

/** Generic, catalog-driven value checks: every editor type has one rule. Bound expressions are checked elsewhere. */
function checkEditorValue(def, value, pointer, err) {
  const label = def.label || def.key;
  switch (def.editor) {
    case 'text':
    case 'textarea':
      if (typeof value !== 'string' && typeof value !== 'number') err(pointer, `${label} must be text.`);
      else if (def.maxLength && String(value).length > def.maxLength) err(pointer, `${label} must be ${def.maxLength} characters or fewer.`);
      break;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) err(pointer, `${label} must be a number.`);
      else if ((def.min !== undefined && value < def.min) || (def.max !== undefined && value > def.max))
        err(pointer, `${label} must be between ${def.min ?? '-∞'} and ${def.max ?? '∞'}.`);
      break;
    case 'boolean':
      if (typeof value !== 'boolean') err(pointer, `${label} must be true or false.`);
      break;
    case 'select':
      if (!def.options.includes(value)) err(pointer, `${label} must be one of: ${def.options.join(', ')}.`);
      break;
    case 'color':
      if (typeof value !== 'string' || !HEX_COLOR.test(value)) err(pointer, `${label} must be a #RRGGBB colour.`);
      break;
    case 'size':
      if (typeof value === 'number') {
        if (value < def.min || value > def.max) err(pointer, `${label} must be between ${def.min} and ${def.max}.`);
      } else if (!def.keywords.includes(value)) err(pointer, `${label} must be a number or one of: ${def.keywords.join(', ')}.`);
      break;
    case 'optionsList':
      if (!isObject(value) || value.source !== 'static' || !Array.isArray(value.items))
        err(pointer, `${label} must be { "source": "static", "items": [...] } (bound sources arrive in Phase 3).`);
      else if (value.items.length > 500) err(pointer, `${label} can have at most 500 items.`);
      else
        value.items.forEach((item, i) => {
          if (!isObject(item)) err(`${pointer}/items/${i}`, 'Each item must be an object.');
        });
      break;
    case 'stringList':
      if (!Array.isArray(value) || value.some((s) => typeof s !== 'string')) err(pointer, `${label} must be a list of text values.`);
      break;
    case 'numberList':
      if (!Array.isArray(value) || value.some((n) => typeof n !== 'number' || n < (def.min ?? 0) || n > (def.max ?? Infinity)))
        err(pointer, `${label} must be a list of numbers.`);
      break;
    case 'pageSize':
      if (!isObject(value) || !Number.isInteger(value.pageSize) || value.pageSize < 1 || value.pageSize > 500)
        err(pointer, `${label}: pageSize must be 1-500.`);
      break;
    case 'rowActions':
      if (!Array.isArray(value)) err(pointer, `${label} must be a list.`);
      else
        value.forEach((a, i) => {
          if (!isObject(a) || typeof a.key !== 'string' || !a.key) err(`${pointer}/${i}/key`, 'Row action key is required.');
        });
      break;
    case 'icon':
      if (typeof value !== 'string' || !isIconName(value)) err(pointer, `${label}: "${value}" is not a Bootstrap icon name (e.g. "star-fill").`);
      break;
    case 'componentRef':
    case 'tabRef':
      if (typeof value !== 'string') err(pointer, `${label} must reference an id.`);
      break;
    case 'listFormula':
      // Increment 81: only a formula (a value expression) is allowed; literals reach here.
      err(pointer, `${label} must be a formula, e.g. app.cart.`);
      break;
    default:
      break; // columns, tabs, json: structural checks live in validateTypeSpecificProps
  }
}

function validatePropValues(values, defs, pointer, err) {
  if (!isObject(values)) return;
  defs.forEach((def) => {
    const value = values[def.key];
    if (value === undefined || value === null || isExprValue(value)) return;
    checkEditorValue(def, value, `${pointer}/${def.key}`, err);
  });
}

/** Design JSON 1.1 component style (catalog styleGroups per type). */
function validateStyle(style, def, pointer, err) {
  if (!isObject(style)) {
    err(pointer, 'style must be an object.');
    return;
  }
  Object.entries(style).forEach(([key, value]) => {
    const prop = STYLE_PROPERTIES[key];
    if (!prop) err(`${pointer}/${key}`, `Unknown style property "${key}".`);
    else if (!def.styleKeys.includes(key)) err(`${pointer}/${key}`, `Style "${key}" does not apply to ${def.label}.`);
    else checkEditorValue({ ...prop, key }, value, `${pointer}/${key}`, err);
  });
}

function slotNamesFor(c) {
  if (c.type === 'Columns') {
    const n = c.props && Number.isInteger(c.props.count) ? c.props.count : 0;
    return Array.from({ length: Math.max(0, Math.min(n, 4)) }, (_, i) => `col${i + 1}`);
  }
  if (c.type === 'Tabs') return (c.props && Array.isArray(c.props.tabs) ? c.props.tabs : []).map((t) => t && t.id).filter(Boolean);
  if (c.type === 'StepWizard') return (c.props && Array.isArray(c.props.steps) ? c.props.steps : []).map((t) => t && t.id).filter(Boolean);
  return [];
}

function validateTypeSpecificProps(c, ptr, err) {
  const p = c.props;
  if (c.type === 'DataGrid') {
    if (!Array.isArray(p.columns) || p.columns.length === 0) err(`${ptr}/props/columns`, 'DataGrid needs at least one column.');
    else
      p.columns.forEach((col, i) => {
        if (!col || typeof col.field !== 'string' || !col.field) err(`${ptr}/props/columns/${i}/field`, 'Column field is required.');
        if (col && col.type !== undefined && !['text', 'number', 'date', 'currency', 'boolean'].includes(col.type))
          err(`${ptr}/props/columns/${i}/type`, 'Column type must be text, number, date, currency or boolean.');
        if (!col) return;
        const cptr = `${ptr}/props/columns/${i}`;
        ['editable', 'required'].forEach((k) => {
          if (col[k] !== undefined && typeof col[k] !== 'boolean') err(`${cptr}/${k}`, `${k} must be true or false.`);
        });
        ['min', 'max'].forEach((k) => {
          if (col[k] !== undefined && col[k] !== null && typeof col[k] !== 'number') err(`${cptr}/${k}`, `${k} must be a number.`);
        });
        if (col.maxLength !== undefined && (!Number.isInteger(col.maxLength) || col.maxLength < 1))
          err(`${cptr}/maxLength`, 'maxLength must be a whole number.');
        if (col.pattern !== undefined) {
          try {
            new RegExp(col.pattern);
          } catch {
            err(`${cptr}/pattern`, 'pattern is not a valid regular expression.');
          }
        }
      });
    if (p.mode === 'editable' && Array.isArray(p.columns) && !p.columns.some((col) => col && col.editable))
      err(`${ptr}/props/columns`, 'An editable grid needs at least one editable column.');
  }
  if (c.type === 'OTPInput' && (!Number.isInteger(p.length ?? 6) || (p.length ?? 6) < 1 || (p.length ?? 6) > 12)) err(`${ptr}/props/length`, 'OTP length must be a whole number from 1 to 12.');
  if (c.type === 'TextBox' && typeof p.pattern === 'string' && p.pattern) {
    try {
      new RegExp(p.pattern);
    } catch {
      err(`${ptr}/props/pattern`, 'pattern is not a valid regular expression.');
    }
  }
  if (c.type === 'DatePicker') {
    ['min', 'max'].forEach((k) => {
      const v = p[k];
      if (v === undefined || v === null || v === '' || v === 'today') return;
      const ok = p.mode === 'time' ? /^\d{2}:\d{2}$/.test(v) : /^\d{4}-\d{2}-\d{2}$/.test(v);
      if (!ok) err(`${ptr}/props/${k}`, p.mode === 'time' ? `${k} must be a time such as 08:00.` : `${k} must be "today" or a date such as 2026-12-31.`);
    });
  }
  if (c.type === 'FileUpload' && p.uploadTarget !== undefined) {
    const t = p.uploadTarget;
    const tptr = `${ptr}/props/uploadTarget`;
    if (!isObject(t)) err(tptr, 'uploadTarget must be an object.');
    else if (t.kind === 'rest') {
      if (!['POST', 'PUT'].includes(t.method || 'POST')) err(`${tptr}/method`, 'method must be POST or PUT.');
      if (typeof t.path !== 'string' || !t.path.startsWith('/') || /:\/\//.test(t.path))
        err(`${tptr}/path`, 'path must be relative to the API base URL, e.g. "/uploads".');
      if (t.field !== undefined && (typeof t.field !== 'string' || !/^[A-Za-z_][\w-]{0,63}$/.test(t.field)))
        err(`${tptr}/field`, 'field must be a form field name.');
    } else if (t.kind === 'gateway') {
      if (typeof t.operationId !== 'string' || !VALID_OPERATION_REF.test(t.operationId))
        err(`${tptr}/operationId`, 'operationId must be a registered operation identifier.');
      ['contentParam', 'nameParam', 'typeParam'].forEach((k) => {
        if (t[k] !== undefined && (typeof t[k] !== 'string' || !/^@?[A-Za-z_]\w{0,127}$/.test(t[k]))) err(`${tptr}/${k}`, `${k} must be a parameter name.`);
      });
    } else err(`${tptr}/kind`, 'kind must be "rest" or "gateway".');
  }
  if (c.type === 'Tabs') {
    if (!Array.isArray(p.tabs) || p.tabs.length === 0) err(`${ptr}/props/tabs`, 'Tabs needs at least one tab.');
    else {
      const seen = new Set();
      p.tabs.forEach((t, i) => {
        if (!t || typeof t.id !== 'string' || !/^tab_[a-z0-9]+$/.test(t.id)) err(`${ptr}/props/tabs/${i}/id`, 'Tab id must look like "tab_main".');
        else if (seen.has(t.id)) err(`${ptr}/props/tabs/${i}/id`, `Duplicate tab id "${t.id}".`);
        else seen.add(t.id);
        if (t && (typeof t.title !== 'string' || !t.title.trim())) err(`${ptr}/props/tabs/${i}/title`, 'Tab title is required.');
      });
      if (p.defaultTab !== undefined && p.defaultTab !== null && !seen.has(p.defaultTab))
        err(`${ptr}/props/defaultTab`, 'defaultTab must be one of the tab ids.');
    }
  }
  if (c.type === 'StepWizard') {
    if (!Array.isArray(p.steps) || p.steps.length === 0) err(`${ptr}/props/steps`, 'Step Wizard needs at least one step.');
    else {
      const seen = new Set();
      if (p.steps.length > 10) err(`${ptr}/props/steps`, 'Step Wizard can have at most 10 steps.');
      p.steps.forEach((t, i) => {
        if (!t || typeof t.id !== 'string' || !/^step_[a-z0-9]+$/.test(t.id)) err(`${ptr}/props/steps/${i}/id`, 'Step id must look like "step_details".');
        else if (seen.has(t.id)) err(`${ptr}/props/steps/${i}/id`, `Duplicate step id "${t.id}".`);
        else seen.add(t.id);
        if (t && (typeof t.title !== 'string' || !t.title.trim())) err(`${ptr}/props/steps/${i}/title`, 'Step title is required.');
      });
    }
  }
  if (c.type === 'NumberInput' && typeof p.min === 'number' && typeof p.max === 'number' && p.min > p.max)
    err(`${ptr}/props/min`, 'Min value cannot be greater than Max value.');
  if (c.type === 'SeatMap' && typeof p.aisleAfter === 'string' && p.aisleAfter.trim() && !/^\s*\d{1,3}(\s*,\s*\d{1,3})*\s*$/.test(p.aisleAfter))
    err(`${ptr}/props/aisleAfter`, 'Aisle after must be seat numbers separated by commas, e.g. 4,10.');
  if (c.type === 'ChipSelect' && Number.isInteger(p.minSelections) && Number.isInteger(p.maxSelections) && p.minSelections > p.maxSelections)
    err(`${ptr}/props/minSelections`, 'Min selections cannot be greater than Max selections.');
  // A static picture is a project asset ("resource:<key>", Project Resources); older designs may hold an https URL.
  if (c.type === 'Image' && typeof p.source === 'string' && p.source && !/^resource:[a-z][a-z0-9_]{0,59}$/.test(p.source) && !/^https?:\/\/[^\s"'<>]+$/.test(p.source))
    err(`${ptr}/props/source`, 'Choose the picture from Project Resources (or bind it to a data source).');
  // An animation is a Lottie asset from Project Resources (packaged with the app), or bound to a value naming one.
  if (c.type === 'Animation' && !isExprValue(p.source) && !(typeof p.source === 'string' && /^resource:[a-z][a-z0-9_]{0,59}$/.test(p.source)))
    err(`${ptr}/props/source`, 'Choose the animation from Project Resources (category Animation).');
  if (c.type === 'Chart' && p.data !== undefined && !isExprValue(p.data)) {
    if (!Array.isArray(p.data) || p.data.some((row) => !isObject(row))) err(`${ptr}/props/data`, 'Chart data must be a list of rows (objects).');
    else if (p.data.length > 500) err(`${ptr}/props/data`, 'Chart data can have at most 500 rows.');
  }
  if (c.type === 'ProgressBar' && typeof p.value === 'number' && typeof p.max === 'number' && p.value > p.max)
    err(`${ptr}/props/value`, 'Value cannot be greater than the maximum.');
  if (c.type === 'Columns' && Array.isArray(p.widths) && Number.isInteger(p.count) && p.widths.length !== p.count)
    err(`${ptr}/props/widths`, `widths must have ${p.count} values (one per column).`);
}

function validateWorkflow(w, ptr, ctx) {
  const { err, checkExpr, variables, hasVariable, variableMessage, dataSources, components, schemaVersion, formulaNames } = ctx;
  if (!Array.isArray(w.nodes)) return;
  const nodes = new Map(w.nodes.filter((n) => n && typeof n.id === 'string').map((n) => [n.id, n]));
  if (!nodes.has(w.start)) err(`${ptr}/start`, `start node "${w.start}" does not exist in this workflow.`);

  const edgesOf = (n) => ['next', 'onError', 'nextTrue', 'nextFalse'].map((k) => [k, n[k]]).filter(([, v]) => v !== undefined && v !== null);
  w.nodes.forEach((n, j) => {
    if (!n || typeof n !== 'object') return;
    const nptr = `${ptr}/nodes/${j}`;
    if (!WORKFLOW_ACTIONS[n.action]) {
      err(`${nptr}/action`, `Unknown action "${n.action}".`);
      return;
    }
    edgesOf(n).forEach(([k, target]) => {
      if (!WORKFLOW_ACTIONS[n.action].branches.includes(k))
        err(`${nptr}/${k}`, ['Condition', 'ResponseCondition'].includes(n.action) ? 'A Condition continues with nextTrue / nextFalse.' : `${n.action} continues with next (and onError).`);
      else if (!nodes.has(target)) err(`${nptr}/${k}`, `Node "${target}" does not exist in this workflow.`);
      else if (target === n.id) err(`${nptr}/${k}`, 'A step cannot continue with itself.');
    });
    const a = n.args && typeof n.args === 'object' ? n.args : {};
    const aptr = `${nptr}/args`;
    const since = WORKFLOW_ACTIONS[n.action].since;
    if (since && compareVersions(schemaVersion, since) < 0) err(`${nptr}/action`, `${n.action} requires schemaVersion ${since}.`);
    switch (n.action) {
      case 'SetVariable':
        if (!hasVariable(a.variable)) err(`${aptr}/variable`, variableMessage(a.variable));
        checkExpr(a.value, `${aptr}/value`);
        break;
      case 'SetProperty':
        if (!components.has(a.component)) err(`${aptr}/component`, `Component "${a.component}" does not exist.`);
        if (typeof a.property !== 'string' || !a.property) err(`${aptr}/property`, 'property is required.');
        checkExpr(a.value, `${aptr}/value`);
        break;
      case 'Refresh':
      case 'CallDataSource':
        if (!dataSources.has(a.dataSourceId)) err(`${aptr}/dataSourceId`, `Data source "${a.dataSourceId}" does not exist.`);
        break;
      case 'SaveSession':
        if (a.token === undefined || a.token === null || a.token === '') err(`${aptr}/token`, 'A token mapping is required.');
        else checkExpr(a.token, `${aptr}/token`);
        // Increment 76: optional user code, sent to the location procedures (geofence sites, tracking).
        if (a.userCode !== undefined && a.userCode !== null && a.userCode !== '') checkExpr(a.userCode, `${aptr}/userCode`);
        break;
      case 'StartTrip':
        if (a.tripId !== undefined && a.tripId !== null && a.tripId !== '') checkExpr(a.tripId, `${aptr}/tripId`);
        break;
      case 'StopTrip':
        break;
      case 'CallPlugin':
        // A plugin method from the fixed catalog (Data > Plugins); whether the project turned it on is checked at export.
        checkPluginCall(a).forEach((e) => err(`${aptr}/${e.key}`, e.message));
        if (a.values && typeof a.values === 'object' && !Array.isArray(a.values))
          Object.entries(a.values).forEach(([k, v]) => {
            if (v !== undefined && v !== null && v !== '') checkExpr(v, `${aptr}/values/${k}`);
          });
        if (a.resultVariable !== undefined && a.resultVariable !== null && a.resultVariable !== '' && !variables.has(a.resultVariable)) err(`${aptr}/resultVariable`, `Variable "${a.resultVariable}" does not exist.`);
        break;
      case 'CheckLocation':
        ['latitudeVariable', 'longitudeVariable', 'accuracyVariable', 'siteVariable'].forEach((k) => {
          if (a[k] !== undefined && a[k] !== null && a[k] !== '' && !variables.has(a[k])) err(`${aptr}/${k}`, `Variable "${a[k]}" does not exist.`);
        });
        if (a.requireInside !== undefined && typeof a.requireInside !== 'boolean') err(`${aptr}/requireInside`, 'requireInside must be true or false.');
        if (a.showMessage !== undefined && typeof a.showMessage !== 'boolean') err(`${aptr}/showMessage`, 'showMessage must be true or false.');
        break;
      case 'ClearSession':
        break;
      case 'OpenLink':
        if (!LINK_KINDS.includes(a.kind)) err(`${aptr}/kind`, `Open link: kind must be one of ${LINK_KINDS.join(', ')}.`);
        if (a.target === undefined || a.target === null || a.target === '') err(`${aptr}/target`, a.kind === 'web' ? 'Enter the web address (https://...).' : a.kind === 'email' ? 'Enter the e-mail address.' : a.kind === 'map' ? 'Enter the place or address.' : a.kind === 'upi' ? 'Enter the UPI ID to pay (e.g. shop@okhdfc).' : 'Enter the phone number.');
        else checkExpr(a.target, `${aptr}/target`);
        if (a.kind === 'web' && typeof a.target === 'string' && !/^https?:\/\//i.test(a.target.trim())) err(`${aptr}/target`, 'A web address starts with https:// (or http://).');
        if (a.kind === 'upi' && typeof a.target === 'string' && !/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(a.target.trim())) err(`${aptr}/target`, 'A UPI ID looks like name@bank, e.g. shop@okhdfc.');
        ['message', 'subject', 'payeeName', 'amount'].forEach((k) => {
          if (a[k] !== undefined && a[k] !== null && a[k] !== '') checkExpr(a[k], `${aptr}/${k}`);
        });
        if (a.countryCode !== undefined && !/^\d{1,4}$/.test(String(a.countryCode))) err(`${aptr}/countryCode`, 'Country code: 1 to 4 digits, e.g. 91.');
        break;
      case 'Navigate':
        if (a.back === true) {
          if (a.resultParams !== undefined) {
            if (!a.resultParams || typeof a.resultParams !== 'object' || Array.isArray(a.resultParams)) err(`${aptr}/resultParams`, 'resultParams must be an object.');
            else Object.entries(a.resultParams).forEach(([k, v]) => {
              if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(k)) err(`${aptr}/resultParams`, `Invalid return parameter name "${k}".`);
              checkExpr(v, `${aptr}/resultParams/${k}`);
            });
          }
          break;
        }
        if (a.mode !== undefined && !['push', 'replace', 'reset'].includes(a.mode)) err(`${aptr}/mode`, 'mode must be push, replace or reset.');
        if (typeof a.routeName !== 'string' || !ROUTE_NAME_PATTERN.test(a.routeName)) err(`${aptr}/routeName`, 'routeName is required (or set "back": true).');
        if (a.params !== undefined) {
          if (!a.params || typeof a.params !== 'object' || Array.isArray(a.params)) err(`${aptr}/params`, 'params must be an object.');
          else Object.entries(a.params).forEach(([k, v]) => checkExpr(v, `${aptr}/params/${k}`));
        }
        break;
      case 'ShowMessage':
        if (a.message === undefined || a.message === '') err(`${aptr}/message`, 'message is required.');
        else checkExpr(a.message, `${aptr}/message`);
        if (a.kind !== undefined && !MESSAGE_KINDS.includes(a.kind)) err(`${aptr}/kind`, 'kind must be "toast" or "alert".');
        if (a.title !== undefined && typeof a.title !== 'string') err(`${aptr}/title`, 'title must be text.');
        break;
      case 'Confirm':
        if (a.message === undefined || a.message === '') err(`${aptr}/message`, 'message is required.');
        else checkExpr(a.message, `${aptr}/message`);
        ['title', 'okText', 'cancelText'].forEach((k) => {
          if (a[k] !== undefined && (typeof a[k] !== 'string' || a[k].length > 60)) err(`${aptr}/${k}`, `${k} must be text of at most 60 characters.`);
        });
        break;
      case 'ClearData':
      case 'ResetToDefault':
        if (a.scope !== undefined && !['screen', 'container', 'selected'].includes(a.scope)) err(`${aptr}/scope`, 'Invalid clear scope.');
        if (a.scope === 'container' && (!a.container || !components.has(a.container))) err(`${aptr}/container`, 'Select an existing container.');
        if (a.scope === 'selected' && (!Array.isArray(a.targets) || !a.targets.length || a.targets.some((id) => !components.has(id)))) err(`${aptr}/targets`, 'Select existing components.');
        if (a.mode !== undefined && !['empty', 'initial', 'default'].includes(a.mode)) err(`${aptr}/mode`, 'Invalid clear mode.');
        break;
      case 'ResetForm':
      case 'Validate':
        if (a.container !== undefined && a.container !== null && !components.has(a.container))
          err(`${aptr}/container`, `Component "${a.container}" does not exist (leave it empty to validate the whole screen).`);
        break;
      case 'CallAndCheck': {
        if (!dataSources.has(a.dataSourceId)) err(`${aptr}/dataSourceId`, `Data source "${a.dataSourceId}" does not exist.`);
        const PATH = /^\$(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/;
        ['codePath', 'messagePath'].forEach((k) => {
          if (a[k] !== undefined && (typeof a[k] !== 'string' || !PATH.test(a[k]))) err(`${aptr}/${k}`, 'Use a response path such as $.resultSets[0].rows[0].MsgCode.');
        });
        if (a.successValue !== undefined && (typeof a.successValue !== 'string' || !a.successValue.length)) err(`${aptr}/successValue`, 'Success value must be text, e.g. "0".');
        ['onSuccess', 'onFailure'].forEach((k) => {
          if (a[k] !== undefined && !['toast', 'alert', 'none'].includes(a[k])) err(`${aptr}/${k}`, `${k} must be toast, alert or none.`);
        });
        ['successTitle', 'failureTitle', 'errorTitle'].forEach((k) => {
          if (a[k] !== undefined && (typeof a[k] !== 'string' || a[k].length > 60)) err(`${aptr}/${k}`, `${k} must be text of at most 60 characters.`);
        });
        break;
      }
      case 'ResponseCondition':
        if (typeof a.path !== 'string' || !/^\$(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/.test(a.path)) err(`${aptr}/path`, 'Use a response path such as $.MsgCode or $[0].MsgCode.');
        if (!['equals', 'notEquals', 'empty', 'notEmpty'].includes(a.operator)) err(`${aptr}/operator`, 'Unsupported comparison.');
        if (['equals', 'notEquals'].includes(a.operator) && (typeof a.value !== 'string' || !a.value.length)) err(`${aptr}/value`, 'Expected value is required.');
        break;
      case 'StopWorkflow':
        break;
      case 'Condition':
        if (typeof a.expr !== 'string' || !a.expr.trim()) err(`${aptr}/expr`, 'expr is required.');
        else if (a.expr.length > MAX_FORMULA_LENGTH) err(`${aptr}/expr`, `expr can have at most ${MAX_FORMULA_LENGTH} characters.`);
        else checkFormula(a.expr, formulaNames()).forEach((m) => err(`${aptr}/expr`, m));
        break;
      case 'CustomScript':
        if (typeof a.code !== 'string' || !a.code.trim()) err(`${aptr}/code`, 'code is required.');
        else if (a.code.length > MAX_SCRIPT_LENGTH) err(`${aptr}/code`, `code can have at most ${MAX_SCRIPT_LENGTH} characters.`);
        else {
          try {
            // Syntax check only: the code is compiled, never run, here.

            new Function('app', `return (async () => {\n${a.code}\n})();`);
          } catch (e) {
            err(`${aptr}/code`, `JavaScript syntax error: ${e.message}`);
          }
        }
        break;
      case 'OpenModal':
      case 'CloseModal': {
        const target = components.get(a.modal);
        if (!target) err(`${aptr}/modal`, `Component "${a.modal}" does not exist.`);
        else if (target.node.type !== 'Modal') err(`${aptr}/modal`, `"${target.node.name}" is not a Modal.`);
        break;
      }
      default:
        break;
    }
  });

  // reachability and cycles
  if (!nodes.has(w.start)) return;
  const state = new Map(); // 1 = visiting, 2 = done
  let cycle = false;
  const visit = (id) => {
    if (!nodes.has(id) || cycle) return;
    if (state.get(id) === 1) {
      cycle = true;
      return;
    }
    if (state.get(id) === 2) return;
    state.set(id, 1);
    edgesOf(nodes.get(id)).forEach(([, t]) => visit(t));
    state.set(id, 2);
  };
  visit(w.start);
  if (cycle) err(`${ptr}/nodes`, 'Workflow contains a cycle; loops are not supported in the POC.');
  w.nodes.forEach((n, j) => {
    if (n && nodes.has(n.id) && !state.has(n.id)) err(`${ptr}/nodes/${j}`, `Node "${n.id}" is not reachable from start.`);
  });
}

function scanStrings(value, pointer, report) {
  if (typeof value === 'string') {
    const kind = findSecret(value);
    if (kind) report(pointer || '/', kind);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => scanStrings(v, `${pointer}/${i}`, report));
  } else if (value && typeof value === 'object') {
    Object.entries(value).forEach(([k, v]) => scanStrings(v, `${pointer}/${k}`, report));
  }
}

/**
 * Project-level rules across screens (FR-SET-001, FR-DJ-006):
 * unique routeName, at most/exactly one initial screen, and (export time) Navigate targets exist.
 * Saves use checkNavigation: false so screens can be designed in any order.
 * screens: [{ screenId, screenName, design }]
 */
function validateProjectDesigns(screens, { requireInitial = false, checkNavigation = true } = {}) {
  const errors = [];
  const routes = new Map();
  let initialCount = 0;
  if (screens.length > LIMITS.MAX_SCREENS_PER_PROJECT)
    errors.push({ field: '/screens', message: `A project can have at most ${LIMITS.MAX_SCREENS_PER_PROJECT} screens.` });

  screens.forEach((s) => {
    const route = s.design && s.design.screen && s.design.screen.routeName;
    if (!route) return;
    if (routes.has(route))
      errors.push({
        field: `/screens/${s.screenId}/screen/routeName`,
        message: `routeName "${route}" is already used by screen "${routes.get(route).screenName}".`,
      });
    else routes.set(route, s);
    if (s.design.screen.isInitial === true) initialCount += 1;
  });
  if (initialCount > 1) errors.push({ field: '/screens', message: 'Only one screen can be the initial screen.' });
  if (requireInitial && initialCount === 0)
    errors.push({ field: '/screens', message: 'Mark exactly one screen as the initial screen (designer › Screen settings › Initial screen).' });

  if (!checkNavigation) return { valid: errors.length === 0, errors };
  screens.forEach((s) => {
    (s.design && Array.isArray(s.design.workflows) ? s.design.workflows : []).forEach((w, wi) => {
      (Array.isArray(w.nodes) ? w.nodes : []).forEach((n, ni) => {
        if (n && n.action === 'Navigate' && n.args && !n.args.back && routes.has(n.args.routeName)) {
          const target = routes.get(n.args.routeName);
          const declared = target.design.screen.parameters || [];
          const supplied = n.args.params || {};
          declared.forEach((p) => {
            if (p.required && (supplied[p.name] === undefined || supplied[p.name] === null || supplied[p.name] === '')) {
              errors.push({
                field: `/screens/${s.screenId}/workflows/${wi}/nodes/${ni}/args/params/${p.name}`,
                message: `Required parameter "${p.name}" must be mapped for "${n.args.routeName}".`,
              });
            }
          });
          Object.keys(supplied).filter((name) => !declared.some((p) => p.name === name)).forEach((name) => {
            errors.push({
              field: `/screens/${s.screenId}/workflows/${wi}/nodes/${ni}/args/params/${name}`,
              message: `Parameter "${name}" is not declared on "${n.args.routeName}".`,
            });
          });
        }
        if (n && n.action === 'Navigate' && n.args && !n.args.back && n.args.routeName && !routes.has(n.args.routeName)) {
          errors.push({
            field: `/screens/${s.screenId}/workflows/${wi}/nodes/${ni}/args/routeName`,
            message: `Navigate target "${n.args.routeName}" is not a screen in this project.`,
          });
        }
      });
    });
  });
  return { valid: errors.length === 0, errors };
}

module.exports = { validateDesign, validateProjectDesigns };
