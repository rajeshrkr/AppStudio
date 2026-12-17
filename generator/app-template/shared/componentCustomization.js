/**
 * Built-in component customization (no imports): one set of rules for the Admin's component editor (Studio), the
 * server that saves it, the design check and the generator.
 *
 * Kept in the master component's definition (DefinitionJson.customization) of a library revision; a project uses the
 * revisions of its library version. Shape:
 *   {
 *     props:      { placeholder: { label, default, hidden, options } }      existing properties: label, default for
 *                                                                          new components, hidden in the Inspector,
 *                                                                          choices of a list property
 *     addedProps: [{ key, label, editor, default, options, help }]       new properties (text, number, yes/no, list,
 *                                                                          colour); the generated code passes them on
 *     events:     [{ key: 'onLongPress', label: 'long pressed' }]        new events the component raises; actions can
 *                                                                          run on them ("When … is long pressed")
 *     source:     '…'                                                    the component's code in the app (APK), when
 *                                                                          changed; null = the standard code
 *   }
 */
export const ADDED_EDITORS = ['text', 'number', 'boolean', 'select', 'color'];
export const PROP_KEY_PATTERN = /^[a-z][A-Za-z0-9]{0,39}$/;
export const EVENT_KEY_PATTERN = /^on[A-Z][A-Za-z0-9]{1,38}$/;
export const LIMITS = { addedProps: 30, events: 10, options: 50, sourceBytes: 200 * 1024 };
const HEX = /^#[0-9A-Fa-f]{6}$/;
/** Names the generated code or React Native already gives a meaning to. */
const RESERVED_PROPS = new Set(['value', 'error', 'style', 'testID', 'children', 'key', 'ref', 'visible', 'enabled', 'responsive', 'layoutWidth', 'open', 'loading', 'rows', 'items', 'selected', 'activeTab', 'activeStep', 'staticView']);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** A value fits a property of this editor (text, number, boolean, select with options, colour). */
function valueProblem(editor, value, options) {
  if (value === undefined || value === null || value === '') return null;
  if (editor === 'text' || editor === 'textarea') return typeof value === 'string' || typeof value === 'number' ? null : 'must be text';
  if (editor === 'number') return typeof value === 'number' && Number.isFinite(value) ? null : 'must be a number';
  if (editor === 'boolean') return typeof value === 'boolean' ? null : 'must be yes or no';
  if (editor === 'select') return (options || []).includes(value) ? null : `must be one of: ${(options || []).join(', ')}`;
  if (editor === 'color') return typeof value === 'string' && HEX.test(value) ? null : 'must be a #RRGGBB colour';
  return null;
}

function optionsProblem(options) {
  if (!Array.isArray(options) || !options.length) return 'needs at least one choice';
  if (options.length > LIMITS.options) return `at most ${LIMITS.options} choices`;
  if (options.some((o) => typeof o !== 'string' || !o.trim() || o.length > 60)) return 'each choice is text of up to 60 characters';
  if (new Set(options).size !== options.length) return 'choices must be different';
  return null;
}

/**
 * Problems of a customization for a component: [{ field, message }] (empty = fine).
 * base: { propDefs: [catalog property definitions], events: [event names] }
 */
export function customizationProblems(customization, base) {
  const out = [];
  const err = (field, message) => out.push({ field, message });
  if (customization === undefined || customization === null) return out;
  if (!isObject(customization)) return [{ field: '', message: 'Customization must be an object.' }];
  const c = customization;
  const defs = new Map((base.propDefs || []).map((p) => [p.key, p]));
  const baseEvents = new Set(base.events || []);

  if (c.props !== undefined) {
    if (!isObject(c.props)) err('props', 'props must be an object.');
    else
      Object.entries(c.props).forEach(([key, o]) => {
        const def = defs.get(key);
        const f = `props.${key}`;
        if (!def) return err(f, `"${key}" is not a property of this component.`);
        if (!isObject(o)) return err(f, 'Settings must be an object.');
        if (o.label !== undefined && (typeof o.label !== 'string' || !o.label.trim() || o.label.length > 60)) err(`${f}.label`, 'Label: 1 to 60 characters.');
        if (o.hidden !== undefined && typeof o.hidden !== 'boolean') err(`${f}.hidden`, 'Hidden must be yes or no.');
        if (o.hidden === true && def.required) err(`${f}.hidden`, `"${def.label || key}" is required and cannot be hidden.`);
        let options = def.options;
        if (o.options !== undefined) {
          if (def.editor !== 'select') err(`${f}.options`, 'Only a list property has choices.');
          else {
            const p = optionsProblem(o.options);
            if (p) err(`${f}.options`, `Choices: ${p}.`);
            else options = o.options;
          }
        }
        if (o.default !== undefined) {
          if (!['text', 'textarea', 'number', 'boolean', 'select', 'color'].includes(def.editor)) err(`${f}.default`, 'This property has no simple default; leave it empty.');
          else {
            const p = valueProblem(def.editor, o.default, options);
            if (p) err(`${f}.default`, `Default ${p}.`);
          }
        } else if (o.options !== undefined && def.default !== undefined && Array.isArray(o.options) && !o.options.includes(def.default)) {
          err(`${f}.default`, `The standard default "${def.default}" is not among the choices: choose a default.`);
        }
      });
  }

  if (c.addedProps !== undefined) {
    if (!Array.isArray(c.addedProps)) err('addedProps', 'Added properties must be a list.');
    else {
      if (c.addedProps.length > LIMITS.addedProps) err('addedProps', `At most ${LIMITS.addedProps} added properties.`);
      const seen = new Set();
      c.addedProps.forEach((p, i) => {
        const f = `addedProps.${i}`;
        if (!isObject(p)) return err(f, 'Each added property must be an object.');
        if (typeof p.key !== 'string' || !PROP_KEY_PATTERN.test(p.key)) err(`${f}.key`, 'Name: camelCase letters and digits, e.g. "maxAmount".');
        else if (defs.has(p.key) || RESERVED_PROPS.has(p.key)) err(`${f}.key`, `"${p.key}" is already a property of this component.`);
        else if (seen.has(p.key)) err(`${f}.key`, `"${p.key}" is added twice.`);
        else seen.add(p.key);
        if (typeof p.label !== 'string' || !p.label.trim() || p.label.length > 60) err(`${f}.label`, 'Label: 1 to 60 characters.');
        if (!ADDED_EDITORS.includes(p.editor)) err(`${f}.editor`, `Type must be one of: ${ADDED_EDITORS.join(', ')}.`);
        if (p.editor === 'select') {
          const problem = optionsProblem(p.options);
          if (problem) err(`${f}.options`, `Choices: ${problem}.`);
        } else if (p.options !== undefined) err(`${f}.options`, 'Only a list property has choices.');
        const problem = valueProblem(p.editor, p.default, p.options);
        if (problem) err(`${f}.default`, `Default ${problem}.`);
        if (p.help !== undefined && (typeof p.help !== 'string' || p.help.length > 200)) err(`${f}.help`, 'Help: up to 200 characters.');
      });
    }
  }

  if (c.events !== undefined) {
    if (!Array.isArray(c.events)) err('events', 'Events must be a list.');
    else {
      if (c.events.length > LIMITS.events) err('events', `At most ${LIMITS.events} added events.`);
      const seen = new Set();
      c.events.forEach((e, i) => {
        const f = `events.${i}`;
        if (!isObject(e)) return err(f, 'Each event must be an object.');
        if (typeof e.key !== 'string' || !EVENT_KEY_PATTERN.test(e.key)) err(`${f}.key`, 'Name: "on" and a capital letter, e.g. "onLongPress".');
        else if (baseEvents.has(e.key)) err(`${f}.key`, `"${e.key}" is already an event of this component.`);
        else if (seen.has(e.key)) err(`${f}.key`, `"${e.key}" is added twice.`);
        else seen.add(e.key);
        if (typeof e.label !== 'string' || !e.label.trim() || e.label.length > 60) err(`${f}.label`, 'Wording: 1 to 60 characters, e.g. "long pressed".');
      });
    }
  }

  if (c.source !== undefined && c.source !== null) {
    if (typeof c.source !== 'string' || !c.source.trim()) err('source', 'Code must be text (or empty for the standard code).');
    else if (c.source.length > LIMITS.sourceBytes) err('source', 'Code is larger than 200 KB.');
    else if (!/export\s+default\b/.test(c.source)) err('source', 'Code must export the component: "export default function …".');
  }
  return out;
}

/**
 * Property definitions with the customization applied: labels, defaults, hidden, choices; then the added properties
 * (marked custom: true). Hidden ones stay in the list with hidden: true (values already saved still apply).
 */
export function customizedPropDefs(propDefs, customization) {
  const c = customization && isObject(customization) ? customization : null;
  if (!c) return propDefs;
  const over = isObject(c.props) ? c.props : {};
  const base = propDefs.map((p) => {
    const o = over[p.key];
    if (!o) return p;
    return {
      ...p,
      ...(o.label ? { label: o.label } : {}),
      ...(o.default !== undefined ? { default: o.default } : {}),
      ...(o.options ? { options: o.options } : {}),
      ...(o.hidden ? { hidden: true } : {}),
    };
  });
  const added = (Array.isArray(c.addedProps) ? c.addedProps : []).map((p) => ({
    key: p.key,
    label: p.label,
    editor: p.editor,
    ...(p.options ? { options: p.options } : {}),
    ...(p.default !== undefined ? { default: p.default } : {}),
    ...(p.help ? { help: p.help } : {}),
    custom: true,
  }));
  return [...base, ...added];
}

/** Event names with the added events. */
export function customizedEvents(events, customization) {
  const added = customization && Array.isArray(customization.events) ? customization.events.map((e) => e.key) : [];
  return [...(events || []), ...added.filter((k) => !(events || []).includes(k))];
}

/** Wording of the added events ({ onLongPress: 'long pressed' }) for "When … is long pressed". */
export function addedEventPhrases(customization) {
  return Object.fromEntries((customization && Array.isArray(customization.events) ? customization.events : []).map((e) => [e.key, e.label]));
}

/** The customization of a placed component (by its master component), or null. map: { [masterComponentId]: customization } */
export function customizationFor(map, node) {
  if (!map || !node) return null;
  const c = map[node.masterComponentId] ?? map[String(node.masterComponentId)];
  return c && isObject(c) ? c : null;
}
