import { describe, expect, test } from 'vitest';
import {
  allNodes,
  canPlace,
  countComponents,
  createNode,
  duplicateNode,
  findNode,
  findReferences,
  insertNode,
  insertionPoint,
  moveNode,
  nudgeNode,
  removeNode,
  setColumnsCount,
  setTabs,
  subtreeDepth,
  updateNode,
} from './treeOps';
import { designHistoryReducer, initialHistory } from './designHistory';
import { CATALOG, paletteGroups, propDefsFor, styleGroupsFor } from './catalogModel';

const ROOT = { parentId: null, slot: null };
const empty = () => ({ schemaVersion: '1.1', screen: { title: 'T', routeName: 't' }, components: [], workflows: [], dataSources: [], variables: [] });

function build() {
  let d = empty();
  const tb = createNode(d, 'TextBox');
  d = insertNode(d, ROOT, 0, tb);
  const cols = createNode(d, 'Columns', { count: 2 });
  d = insertNode(d, ROOT, 1, cols);
  const btn = createNode(d, 'Button');
  d = insertNode(d, { parentId: cols.id, slot: 'col2' }, 0, btn);
  return { d, tb, cols, btn };
}

describe('catalog model', () => {
  test('palette lists every catalog component; Columns expands to 1-4 variants', () => {
    const items = paletteGroups().flatMap((g) => g.items);
    const types = new Set(items.map((i) => i.type));
    Object.keys(CATALOG.components).forEach((t) => expect(types.has(t)).toBe(true));
    expect(items.filter((i) => i.type === 'Columns').map((i) => i.presetProps.count)).toEqual([1, 2, 3, 4]);
  });

  test('input components get the shared label/required/help props first', () => {
    expect(
      propDefsFor('Dropdown')
        .slice(0, 2)
        .map((p) => p.key),
    ).toEqual(['label', 'required']);
    expect(propDefsFor('Container').map((p) => p.key)).not.toContain('background'); // hidden legacy prop
  });

  test('style groups come from the catalog per type', () => {
    expect(styleGroupsFor('Button').map((g) => g.key)).toEqual(['layout', 'spacing', 'background', 'border', 'text']);
    expect(styleGroupsFor('Map').map((g) => g.key)).not.toContain('text');
  });
});

describe('tree operations', () => {
  test('createNode gives unique ids (spec pattern), unique camelCase names, defaults and slots', () => {
    const { d } = build();
    const ids = allNodes(d).map((x) => x.node.id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id).toMatch(/^cmp_[a-z0-9]{8}$/));
    const t2 = createNode(d, 'TextBox');
    expect(t2.name).toBe('textBox2');
    expect(t2.props).toMatchObject({ label: 'Text Box', placeholder: 'Enter value', inputType: 'text' });
    const tabs = createNode(d, 'Tabs');
    expect(Object.keys(tabs.slots)).toEqual(['tab_one', 'tab_two']);
  });

  test('operations are immutable', () => {
    const { d, tb } = build();
    const before = JSON.stringify(d);
    updateNode(d, tb.id, (n) => {
      n.props.label = 'Changed';
    });
    removeNode(d, tb.id);
    moveNode(d, tb.id, ROOT, 2);
    expect(JSON.stringify(d)).toBe(before);
  });

  test('move within the same list adjusts the index; move into a slot works', () => {
    const { d, tb, cols, btn } = build();
    const down = moveNode(d, tb.id, ROOT, 2);
    expect(down.components.map((n) => n.id)).toEqual([cols.id, tb.id]);
    const into = moveNode(d, tb.id, { parentId: cols.id, slot: 'col1' }, 0);
    expect(findNode(into, tb.id)).toMatchObject({ parentId: cols.id, slot: 'col1', index: 0 });
    expect(findNode(into, btn.id).slot).toBe('col2');
    expect(nudgeNode(d, cols.id, -1).components[0].id).toBe(cols.id);
  });

  test('rules: no drop into leaves, into itself, Tabs in Tabs, depth > 6, > 150 components', () => {
    const { d, tb, cols } = build();
    expect(canPlace(d, createNode(d, 'Button'), { parentId: tb.id, slot: null }).ok).toBe(false);
    expect(canPlace(d, cols, { parentId: cols.id, slot: 'col1' }, cols.id).reason).toMatch(/inside itself/);

    const tabs = createNode(d, 'Tabs');
    const withTabs = insertNode(d, ROOT, 0, tabs);
    expect(canPlace(withTabs, createNode(withTabs, 'Tabs'), { parentId: tabs.id, slot: 'tab_one' }).reason).toMatch(/Tabs/);

    let deep = empty();
    let ref = ROOT;
    for (let i = 0; i < 6; i += 1) {
      const c = createNode(deep, 'Container');
      deep = insertNode(deep, ref, 0, c);
      ref = { parentId: c.id, slot: null };
    }
    expect(canPlace(deep, createNode(deep, 'Button'), ref).reason).toMatch(/6 levels/);

    let many = empty();
    for (let i = 0; i < 150; i += 1) many = insertNode(many, ROOT, 0, createNode(many, 'DisplayField'));
    expect(countComponents(many)).toBe(150);
    expect(canPlace(many, createNode(many, 'Button'), ROOT).reason).toMatch(/150/);
  });

  test('duplicate copies a subtree with fresh ids and names, right after the original', () => {
    const { d, cols, btn } = build();
    const { design, newId } = duplicateNode(d, cols.id);
    expect(design.components.map((n) => n.id)).toEqual([d.components[0].id, cols.id, newId]);
    const copy = findNode(design, newId).node;
    expect(copy.slots.col2[0].id).not.toBe(btn.id);
    expect(copy.slots.col2[0].name).not.toBe(btn.name);
    expect(subtreeDepth(copy)).toBe(2);
  });

  test('reducing Columns count moves components into the last column (nothing lost)', () => {
    const { d, cols, btn } = build();
    const one = setColumnsCount(d, cols.id, 1);
    expect(Object.keys(findNode(one, cols.id).node.slots)).toEqual(['col1']);
    expect(findNode(one, btn.id).slot).toBe('col1');
  });

  test('removing a tab moves its components into the first tab', () => {
    let d = empty();
    const tabs = createNode(d, 'Tabs');
    d = insertNode(d, ROOT, 0, tabs);
    const b = createNode(d, 'Button');
    d = insertNode(d, { parentId: tabs.id, slot: 'tab_two' }, 0, b);
    const next = setTabs(d, tabs.id, [{ id: 'tab_one', title: 'Only' }]);
    expect(findNode(next, b.id).slot).toBe('tab_one');
  });

  test('references are found before delete', () => {
    let d = empty();
    const dd = createNode(d, 'Dropdown');
    d = insertNode(d, ROOT, 0, dd);
    const cd = createNode(d, 'CascadingDropdown');
    cd.props.parentId = dd.id;
    d = insertNode(d, ROOT, 1, cd);
    const df = createNode(d, 'DisplayField');
    df.props.value = { type: 'component', id: dd.id, property: 'value' };
    d = insertNode(d, ROOT, 2, df);
    expect(findReferences(d, [dd.id])).toEqual(expect.arrayContaining([`${cd.name} (parent dropdown)`, `${df.name} properties`]));
  });

  test('click-insert goes after a selected leaf, inside a selected container, or into the active tab', () => {
    const { d, tb, cols } = build();
    expect(insertionPoint(d, null)).toEqual({ ref: ROOT, index: 2 });
    expect(insertionPoint(d, tb.id)).toEqual({ ref: ROOT, index: 1 });
    expect(insertionPoint(d, cols.id)).toEqual({ ref: { parentId: cols.id, slot: 'col1' }, index: 0 });
    let t = empty();
    const tabs = createNode(t, 'Tabs');
    t = insertNode(t, ROOT, 0, tabs);
    expect(insertionPoint(t, tabs.id, { [tabs.id]: 'tab_two' }).ref.slot).toBe('tab_two');
  });
});

describe('undo / redo history', () => {
  const a = { components: [{ id: 'cmp_aaaaaaaa' }] };
  const b = { components: [] };
  const c = { components: [{ id: 'cmp_cccccccc' }] };

  test('apply, undo, redo; new edit clears redo', () => {
    let s = designHistoryReducer(initialHistory, { type: 'load', design: a });
    s = designHistoryReducer(s, { type: 'apply', design: b });
    s = designHistoryReducer(s, { type: 'undo' });
    expect(s.present).toBe(a);
    s = designHistoryReducer(s, { type: 'redo' });
    expect(s.present).toBe(b);
    s = designHistoryReducer(s, { type: 'undo' });
    s = designHistoryReducer(s, { type: 'apply', design: c });
    expect(s.future).toEqual([]);
  });

  test('edits with the same key within 1 s coalesce into one undo step', () => {
    let s = designHistoryReducer(initialHistory, { type: 'load', design: a });
    s = designHistoryReducer(s, { type: 'apply', design: b, key: 'x:label', now: 1000 });
    s = designHistoryReducer(s, { type: 'apply', design: c, key: 'x:label', now: 1500 });
    expect(s.past).toHaveLength(1);
    s = designHistoryReducer(s, { type: 'undo' });
    expect(s.present).toBe(a);
  });

  test('selection is dropped when undo removes the selected component', () => {
    let s = designHistoryReducer(initialHistory, { type: 'load', design: b });
    s = designHistoryReducer(s, { type: 'apply', design: c, select: 'cmp_cccccccc' });
    s = designHistoryReducer(s, { type: 'undo' });
    expect(s.selectedId).toBe(null);
  });
});
