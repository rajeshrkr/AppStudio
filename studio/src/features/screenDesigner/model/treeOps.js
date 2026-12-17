/**
 * Pure, immutable operations on a Design JSON component tree. Every designer edit goes through here,
 * so palette drops, canvas drags, outline moves and keyboard shortcuts share one set of rules.
 *
 * A location is a "ref": { parentId: null | componentId, slot: null | 'col1' | 'tab_x' }.
 * parentId null = screen root; slot null on a Container = its children.
 */
import { MAX_COMPONENTS, MAX_DEPTH, defaultPropsFor, getDef, slotNamesFor } from './catalogModel';
import { freeComponentName } from '@app-template/shared/componentNameRules';

const clone = (v) => structuredClone(v);
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

// ------------------------------------------------------------------ traversal
/** Calls fn(node, { parentId, slot, index, depth, list }) for every component, depth-first. */
export function walk(design, fn) {
  const visit = (list, parentId, slot, depth) => {
    (list || []).forEach((node, index) => {
      fn(node, { parentId, slot, index, depth, list });
      if (Array.isArray(node.children)) visit(node.children, node.id, null, depth + 1);
      if (node.slots) Object.keys(node.slots).forEach((s) => visit(node.slots[s], node.id, s, depth + 1));
    });
  };
  visit(design.components, null, null, 1);
}

export function allNodes(design) {
  const out = [];
  walk(design, (node, loc) => out.push({ node, ...loc }));
  return out;
}

export function countComponents(design) {
  let n = 0;
  walk(design, () => {
    n += 1;
  });
  return n;
}

export function findNode(design, id) {
  let found = null;
  walk(design, (node, loc) => {
    if (!found && node.id === id) found = { node, ...loc };
  });
  return found;
}

/** Ids of a node and everything inside it. */
export function subtreeIds(node) {
  const ids = [node.id];
  (node.children || []).forEach((c) => ids.push(...subtreeIds(c)));
  Object.values(node.slots || {}).forEach((list) => list.forEach((c) => ids.push(...subtreeIds(c))));
  return ids;
}

/** Levels inside a node including itself (leaf = 1). */
export function subtreeDepth(node) {
  const kids = [...(node.children || []), ...Object.values(node.slots || {}).flat()];
  return 1 + (kids.length ? Math.max(...kids.map(subtreeDepth)) : 0);
}

/** The mutable list addressed by a ref inside a (cloned) design; null if the ref is invalid. */
function listAt(design, ref) {
  if (!ref.parentId) {
    if (!Array.isArray(design.components)) design.components = [];
    return design.components;
  }
  const hit = findNode(design, ref.parentId);
  if (!hit) return null;
  const parent = hit.node;
  const def = getDef(parent.type);
  if (def?.container === 'children') {
    if (!Array.isArray(parent.children)) parent.children = [];
    return parent.children;
  }
  if (def?.container === 'slots') {
    if (!ref.slot || !slotNamesFor(parent).includes(ref.slot)) return null;
    parent.slots = parent.slots || {};
    if (!Array.isArray(parent.slots[ref.slot])) parent.slots[ref.slot] = [];
    return parent.slots[ref.slot];
  }
  return null;
}

export function listLength(design, ref) {
  const copy = clone(design);
  const list = listAt(copy, ref);
  return list ? list.length : 0;
}

/** Depth of the list addressed by ref (root list = 1). */
function depthOfRef(design, ref) {
  if (!ref.parentId) return 1;
  const hit = findNode(design, ref.parentId);
  return hit ? hit.depth + 1 : 1;
}

/** Ancestor types of a ref, nearest last. */
function ancestorTypes(design, ref) {
  const types = [];
  let current = ref.parentId;
  while (current) {
    const hit = findNode(design, current);
    if (!hit) break;
    types.unshift(hit.node.type);
    current = hit.parentId;
  }
  return types;
}

// ------------------------------------------------------------------ rules
/**
 * Can `node` (new, or an existing one when movingId is set) be placed at `ref`?
 * Same rules as the server validator: containers only, depth <= 6, Tabs not in Tabs, <= 150 components.
 */
export function canPlace(design, node, ref, movingId = null) {
  if (ref.parentId) {
    const parent = findNode(design, ref.parentId);
    if (!parent) return { ok: false, reason: 'The target no longer exists.' };
    const def = getDef(parent.node.type);
    if (!def?.container) return { ok: false, reason: `${def?.label || parent.node.type} cannot contain components.` };
    if (def.container === 'slots' && !slotNamesFor(parent.node).includes(ref.slot)) return { ok: false, reason: 'That area no longer exists.' };
    if (movingId && subtreeIds(findNode(design, movingId).node).includes(ref.parentId)) {
      return { ok: false, reason: 'A component cannot be moved inside itself.' };
    }
  }
  const types = ancestorTypes(design, ref);
  if (getDef(node.type)?.topLevelOnly && ref.parentId)
    return { ok: false, reason: `${getDef(node.type).label} can only be placed at the top level of the screen.` };
  if (node.type === 'Tabs' && types.includes('Tabs')) return { ok: false, reason: 'Tabs cannot be placed inside Tabs.' };
  if (types.includes('Tabs') && JSON.stringify(node).includes('"type":"Tabs"') && node.type !== 'Tabs') {
    return { ok: false, reason: 'Tabs cannot be placed inside Tabs.' };
  }
  if (types.includes('StepWizard') && JSON.stringify(node).includes('"type":"StepWizard"'))
    return { ok: false, reason: 'A Step Wizard cannot be placed inside another Step Wizard.' };
  if (depthOfRef(design, ref) + subtreeDepth(node) - 1 > MAX_DEPTH) return { ok: false, reason: `Layouts can be nested at most ${MAX_DEPTH} levels deep.` };
  if (!movingId && countComponents(design) + subtreeIds(node).length > MAX_COMPONENTS) {
    return { ok: false, reason: `A screen can contain at most ${MAX_COMPONENTS} components.` };
  }
  return { ok: true };
}

// ------------------------------------------------------------------ ids & names
export function newComponentId(design, extraTaken = []) {
  const taken = new Set([...allNodes(design).map((x) => x.node.id), ...extraTaken]);
  for (;;) {
    let s = '';
    for (let i = 0; i < 8; i += 1) s += ID_ALPHABET[Math.floor(Math.random() * ID_ALPHABET.length)];
    const id = `cmp_${s}`;
    if (!taken.has(id)) return id;
  }
}

/** New component name: the type (or the copied name) with a number, e.g. textBox1 (rules: shared/componentNameRules). */
export function uniqueName(design, base, extraTaken = []) {
  return freeComponentName(base || 'component', [...allNodes(design).map((x) => x.node.name), ...extraTaken], { numbered: true });
}

/** Builds a new component node with catalog defaults, a unique id and name, and empty slots. */
export function createNode(design, type, presetProps = null) {
  const def = getDef(type);
  if (!def) throw new Error(`Unknown component type ${type}`);
  const node = { id: newComponentId(design), type, name: uniqueName(design, type), props: defaultPropsFor(type, presetProps) };
  if (def.container === 'children') node.children = [];
  if (def.container === 'slots') node.slots = Object.fromEntries(slotNamesFor(node).map((s) => [s, []]));
  return node;
}

// ------------------------------------------------------------------ edits
export function insertNode(design, ref, index, node) {
  const next = clone(design);
  const list = listAt(next, ref);
  if (!list) throw new Error('Invalid drop target.');
  list.splice(Math.max(0, Math.min(index, list.length)), 0, clone(node));
  return next;
}

export function removeNode(design, id) {
  const next = clone(design);
  const hit = findNode(next, id);
  if (!hit) return design;
  hit.list.splice(hit.index, 1);
  return next;
}

/** Moves a node to ref/index. index is the position in the target list before the node is removed. */
export function moveNode(design, id, ref, index) {
  const hit = findNode(design, id);
  if (!hit) return design;
  const sameList = (hit.parentId || null) === (ref.parentId || null) && (hit.slot || null) === (ref.slot || null);
  let target = index;
  if (sameList && hit.index < index) target -= 1;
  if (sameList && target === hit.index) return design;
  const removed = removeNode(design, id);
  return insertNode(removed, ref, target, hit.node);
}

/** Moves a node one step up/down within its list. */
export function nudgeNode(design, id, delta) {
  const hit = findNode(design, id);
  if (!hit) return design;
  const to = hit.index + delta;
  if (to < 0 || to >= hit.list.length) return design;
  return moveNode(design, id, { parentId: hit.parentId, slot: hit.slot }, delta > 0 ? to + 1 : to);
}

/** Applies updater(nodeCopy) to one node; updater mutates the copy. */
export function updateNode(design, id, updater) {
  const next = clone(design);
  const hit = findNode(next, id);
  if (!hit) return design;
  updater(hit.node);
  return next;
}

/** Deep copy with fresh ids/names, inserted right after the original. */
export function duplicateNode(design, id) {
  const hit = findNode(design, id);
  if (!hit) return { design, newId: null };
  const takenIds = [];
  const takenNames = [];
  const remap = (node) => {
    const copy = clone(node);
    copy.id = newComponentId(design, takenIds);
    takenIds.push(copy.id);
    copy.name = uniqueName(design, node.name.replace(/\d+$/, ''), takenNames);
    takenNames.push(copy.name);
    if (copy.children) copy.children = copy.children.map(remap);
    if (copy.slots)
      Object.keys(copy.slots).forEach((s) => {
        copy.slots[s] = copy.slots[s].map(remap);
      });
    return copy;
  };
  const copy = remap(hit.node);
  const check = canPlace(design, copy, { parentId: hit.parentId, slot: hit.slot });
  if (!check.ok) return { design, newId: null, reason: check.reason };
  return { design: insertNode(design, { parentId: hit.parentId, slot: hit.slot }, hit.index + 1, copy), newId: copy.id };
}

/** Columns count change: removed columns' components move into the last remaining column. */
export function setColumnsCount(design, id, count) {
  return updateNode(design, id, (node) => {
    const old = slotNamesFor(node);
    node.props = { ...node.props, count };
    const keep = slotNamesFor(node);
    const slots = node.slots || {};
    const moved = old.filter((s) => !keep.includes(s)).flatMap((s) => slots[s] || []);
    node.slots = Object.fromEntries(keep.map((s) => [s, [...(slots[s] || [])]]));
    node.slots[keep[keep.length - 1]].push(...moved);
    if (Array.isArray(node.props.widths) && node.props.widths.length !== count) delete node.props.widths;
  });
}

/** Tabs list change: slots follow tab ids; a removed tab's components move into the first tab. */
export function setTabs(design, id, tabs, key = 'tabs') {
  return updateNode(design, id, (node) => {
    const slots = node.slots || {};
    const keep = tabs.map((t) => t.id);
    const moved = Object.keys(slots)
      .filter((s) => !keep.includes(s))
      .flatMap((s) => slots[s] || []);
    node.props = { ...node.props, [key]: tabs };
    node.slots = Object.fromEntries(keep.map((s) => [s, [...(slots[s] || [])]]));
    if (keep.length) node.slots[keep[0]].push(...moved);
    if (node.props.defaultTab && !keep.includes(node.props.defaultTab)) delete node.props.defaultTab;
  });
}

/** Where else is a component referenced? Used to warn before deleting it. */
export function findReferences(design, ids) {
  const targets = new Set(ids);
  const refs = [];
  const scan = (value, where) => {
    if (!value || typeof value !== 'object') return;
    if (value.type === 'component' && targets.has(value.id)) refs.push(where);
    Object.values(value).forEach((v) => scan(v, where));
  };
  allNodes(design).forEach(({ node }) => {
    if (targets.has(node.id)) return;
    if (node.props?.parentId && targets.has(node.props.parentId)) refs.push(`${node.name} (parent dropdown)`);
    scan(node.props, `${node.name} properties`);
  });
  (design.dataSources || []).forEach((d) => {
    (d.outputs || []).forEach((o) => {
      if (targets.has(o.target?.component)) refs.push(`data source ${d.id} output`);
    });
    scan(d.inputs, `data source ${d.id} inputs`);
  });
  (design.workflows || []).forEach((w) => {
    (w.nodes || []).forEach((n) => {
      if (targets.has(n.args?.component) || targets.has(n.args?.modal)) refs.push(`workflow "${w.name}"`);
    });
    scan(w.nodes, `workflow "${w.name}"`);
  });
  return [...new Set(refs)];
}

/** Where should a click-inserted component go, given the current selection? */
export function insertionPoint(design, selectedId, activeTabs = {}) {
  if (!selectedId) return { ref: { parentId: null, slot: null }, index: (design.components || []).length };
  const hit = findNode(design, selectedId);
  if (!hit) return { ref: { parentId: null, slot: null }, index: (design.components || []).length };
  const def = getDef(hit.node.type);
  if (def?.container === 'children') return { ref: { parentId: hit.node.id, slot: null }, index: (hit.node.children || []).length };
  if (def?.container === 'slots') {
    const slots = slotNamesFor(hit.node);
    const slot =
      (hit.node.type === 'Tabs' || hit.node.type === 'StepWizard') && activeTabs[hit.node.id] && slots.includes(activeTabs[hit.node.id])
        ? activeTabs[hit.node.id]
        : slots[0];
    return { ref: { parentId: hit.node.id, slot }, index: ((hit.node.slots || {})[slot] || []).length };
  }
  return { ref: { parentId: hit.parentId, slot: hit.slot }, index: hit.index + 1 };
}
