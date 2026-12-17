'use strict';

/**
 * Generated code uses the component names the developer typed in the Studio (txtMobileNo, btnSubmit), not the
 * Studio's internal ids (cmp_lguser01): in the screen state, the field rules, the action steps and the data calls.
 * Only the generated copy of the design is changed; the Studio keeps its ids (Preview, saved designs).
 *
 * Runs after the design was validated, so every name is a unique camelCase name on the screen
 * (designValidator: letters and digits, no spaces or special characters, not a reserved word).
 */
const COMPONENT_ID = /^cmp_[a-z0-9]{8}$/;

/** Every component of the design (nested in children and slots): id -> name. */
function componentIdNames(design) {
  const names = new Map();
  const visit = (value) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object') return;
    if (typeof value.id === 'string' && COMPONENT_ID.test(value.id) && typeof value.name === 'string' && value.type) names.set(value.id, value.name);
    Object.values(value).forEach(visit);
  };
  visit(design.components || []);
  return names;
}

/**
 * Copy of the design with every component id replaced by the component's name, also in references such as
 * "cmp_wizard01#step_details" (a step of a wizard) and in object keys.
 * Returns { design, studioIds: Map(name -> Studio id) } (the generated code mentions the Studio id in a comment).
 */
function withComponentNames(design) {
  const names = componentIdNames(design);
  const swap = (text) => {
    if (typeof text !== 'string' || !text.startsWith('cmp_')) return text;
    const [base, ...rest] = text.split('#');
    return names.has(base) ? [names.get(base), ...rest].join('#') : text;
  };
  const copy = (value) => {
    if (Array.isArray(value)) return value.map(copy);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [swap(k), copy(v)]));
    return swap(value);
  };
  return { design: copy(design), studioIds: new Map([...names].map(([id, name]) => [name, id])) };
}

module.exports = { withComponentNames, componentIdNames };
