/**
 * Studio view of the shared component catalog (generator/src/catalog/componentCatalog.json).
 * Palette, property panel, style editor and canvas all read component knowledge from here.
 */
import catalog from '@catalog/componentCatalog.json';
import { addedEventPhrases, customizationFor, customizedEvents, customizedPropDefs } from '@app-template/shared/componentCustomization';

export const CATALOG = catalog;
export const COMPONENT_TYPES = Object.keys(catalog.components);
export const CURRENT_SCHEMA_VERSION = catalog.catalogVersion; // "1.2" (CR-002)
export const MAX_COMPONENTS = 150;
export const MAX_DEPTH = 6;

export function getDef(type) {
  return catalog.components[type] || null;
}

/** Property definitions for a type, input props (label/required/...) first. */
export function propDefsFor(type) {
  const def = getDef(type);
  if (!def) return [];
  return [...(def.input ? catalog.inputProps : []), ...def.props].filter((p) => !p.hidden);
}

// ---- Component library customizations of the open project (Admin's component editor) -------------------------
// { [masterComponentId]: { props, addedProps, events, source } }, loaded by the Screen Designer for its project.
let projectCustomizations = {};
export function setProjectCustomizations(map) {
  projectCustomizations = map && typeof map === 'object' ? map : {};
}
/** The customization of a placed component (by its master component), or null. */
export const customizationOfNode = (node) => customizationFor(projectCustomizations, node);

/** Inspector properties of a placed component: its library customization applied, hidden ones left out. */
export function propDefsForNode(node) {
  return customizedPropDefs(propDefsFor(node.type), customizationOfNode(node)).filter((p) => !p.hidden);
}
/** Events of a placed component, with the ones added in the library. */
export function eventsForNode(node) {
  return customizedEvents(getDef(node.type)?.events || [], customizationOfNode(node));
}
/** "is long pressed" for an event added in the library (built-in events: EVENT_PHRASE). */
export function addedEventPhrase(node, event) {
  const label = addedEventPhrases(customizationOfNode(node))[event];
  return label ? `is ${label}` : null;
}
/** Props a new component of this master starts with: the library's defaults (standard and added properties). */
export function customDefaultProps(masterComponentId, type) {
  const custom = customizationFor(projectCustomizations, { masterComponentId });
  if (!custom) return {};
  const out = {};
  customizedPropDefs(propDefsFor(type), custom).forEach((p) => {
    const changed = (custom.props && custom.props[p.key] && custom.props[p.key].default !== undefined) || p.custom;
    if (changed && p.default !== undefined) out[p.key] = structuredClone(p.default);
  });
  return out;
}

export function commonPropDefs() {
  return catalog.commonProps;
}

/** Style groups applicable to a type: [{ key, label, properties: [{ key, ...def }] }]. */
export function styleGroupsFor(type) {
  const def = getDef(type);
  if (!def) return [];
  return def.styleGroups.map((g) => ({
    key: g,
    label: catalog.styleGroups[g].label,
    properties: catalog.styleGroups[g].properties.map((p) => ({ key: p, ...catalog.styleProperties[p] })),
  }));
}

export const isContainerType = (type) => Boolean(getDef(type)?.container);

/** Slot names of a container node: Columns col1..colN, Tabs tab ids. Container uses "children". */
export function slotNamesFor(node) {
  if (node.type === 'Columns') {
    const n = Math.max(1, Math.min(4, Number(node.props?.count) || 1));
    return Array.from({ length: n }, (_, i) => `col${i + 1}`);
  }
  if (node.type === 'Tabs') return (node.props?.tabs || []).map((t) => t.id);
  if (node.type === 'StepWizard') return (node.props?.steps || []).map((t) => t.id);
  return [];
}

/** Palette entries grouped by catalog palette group; Columns expands into its 1-4 column variants. */
export function paletteGroups() {
  return catalog.paletteGroups.map((group) => ({
    group,
    items: Object.entries(catalog.components)
      .filter(([, def]) => def.group === group)
      .flatMap(([type, def]) =>
        def.variants
          ? def.variants.map((v, i) => ({ key: `${type}:${i}`, type, label: v.label, icon: v.icon, presetProps: v.props, def }))
          : [{ key: type, type, label: def.label, icon: def.icon, presetProps: null, def }],
      ),
  }));
}

/** Default props for a new component of `type` (catalog defaults + type defaults + preset). */
export function defaultPropsFor(type, presetProps) {
  const def = getDef(type);
  const props = {};
  propDefsFor(type).forEach((p) => {
    if (p.default !== undefined) props[p.key] = structuredClone(p.default);
  });
  Object.assign(props, structuredClone(def.defaults || {}), structuredClone(presetProps || {}));
  return props;
}

/** Human summary of a bound value expression, e.g. "site.value". */
export function describeExpression(value, nameById) {
  if (!value || typeof value !== 'object') return '';
  switch (value.type) {
    case 'component':
      return `${nameById?.get(value.id) || value.id}.${value.property}`;
    case 'variable':
      return value.id.replace(/^var_/, '$');
    case 'screenParam':
      return `param.${value.name}`;
    case 'eventArg':
      return `event.${value.path}`;
    case 'formula':
      return `= ${value.expr}`;
    case 'script':
      return `${value.handler}()`;
    default:
      return '';
  }
}

export const isExpression = (v) =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v) && ['component', 'variable', 'screenParam', 'eventArg', 'formula', 'script'].includes(v.type));
