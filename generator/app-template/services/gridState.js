/**
 * Change tracking for the editable grid (FR-CMP-014): edits to loaded rows, added rows and deleted rows.
 *
 * Grid state in the screen store:
 *   rows        the rows as loaded (never changed by editing)
 *   edits       { rowKey: { field: value } } for loaded rows
 *   added       [{ key: 'new-1', row: { ... } }]
 *   deleted     [rowKey]
 *   changes     { added: [row], modified: [row], deleted: [row] }  - only real changes, ready to send
 *   changeKeys  { added: [rowKey], modified: [rowKey] }              - row keys in the same order (for cell errors)
 *   cellErrors  { rowKey: { field: message } }
 * Shared by generated apps and the Studio preview. No imports.
 */

export const EMPTY_GRID_EDITS = Object.freeze({
  edits: {},
  added: [],
  deleted: [],
  changes: { added: [], modified: [], deleted: [] },
  changeKeys: { added: [], modified: [] },
  cellErrors: {},
});

/** A fresh copy of the empty edit state (after loading rows, or after a save and refresh). */
export const emptyGridEdits = () => JSON.parse(JSON.stringify(EMPTY_GRID_EDITS));

/** Stable key of a loaded row: the rowKey field when set, otherwise its position. */
export function rowKeyOf(row, index, rowKey) {
  return rowKey && row && row[rowKey] !== null && row[rowKey] !== undefined ? String(row[rowKey]) : `#${index}`;
}

const same = (a, b) => String(a ?? '') === String(b ?? '');

/** Rows to display: loaded rows with edits applied, then added rows. status: null | 'modified' | 'added' | 'deleted'. */
export function gridView(rows, state, rowKey) {
  const s = state || EMPTY_GRID_EDITS;
  const edits = s.edits || {};
  const deleted = new Set(s.deleted || []);
  const loaded = (Array.isArray(rows) ? rows : []).map((row, index) => {
    const key = rowKeyOf(row, index, rowKey);
    const edit = edits[key];
    const merged = edit ? { ...row, ...edit } : row;
    const status = deleted.has(key) ? 'deleted' : edit && Object.keys(edit).length ? 'modified' : null;
    return { key, row: merged, original: row, status, index };
  });
  const added = (s.added || []).map((a, i) => ({ key: a.key, row: a.row, original: null, status: 'added', index: loaded.length + i }));
  return [...loaded, ...added];
}

/** Derives `changes` and `changeKeys` from the edit state. */
export function computeChanges(rows, state, rowKey) {
  const view = gridView(rows, state, rowKey);
  const changes = { added: [], modified: [], deleted: [] };
  const changeKeys = { added: [], modified: [] };
  view.forEach((v) => {
    if (v.status === 'added') {
      changes.added.push(v.row);
      changeKeys.added.push(v.key);
    } else if (v.status === 'deleted') {
      changes.deleted.push(v.original);
    } else if (v.status === 'modified') {
      changes.modified.push(v.row);
      changeKeys.modified.push(v.key);
    }
  });
  return { changes, changeKeys };
}

function finish(rows, next, rowKey) {
  return { ...next, ...computeChanges(rows, next, rowKey) };
}

/** Converts typed text to the column's type where it is unambiguous (numbers); everything else stays as typed. */
export function cellValue(column, text) {
  if ((column.type === 'number' || column.type === 'currency') && typeof text === 'string' && text.trim() !== '' && Number.isFinite(Number(text)))
    return Number(text);
  return text;
}

/** Edit one cell. Returns the next edit state (edits/added/deleted/changes/changeKeys/cellErrors). */
export function editCell(rows, state, rowKey, key, field, value) {
  const s = state || EMPTY_GRID_EDITS;
  const cellErrors = { ...(s.cellErrors || {}) };
  if (cellErrors[key] && cellErrors[key][field]) {
    const { [field]: _removed, ...rest } = cellErrors[key];
    cellErrors[key] = rest;
  }
  const addedIndex = (s.added || []).findIndex((a) => a.key === key);
  if (addedIndex >= 0) {
    const added = s.added.map((a, i) => (i === addedIndex ? { key: a.key, row: { ...a.row, [field]: value } } : a));
    return finish(rows, { ...s, added, cellErrors }, rowKey);
  }
  const original = gridView(rows, { edits: {}, added: [], deleted: [] }, rowKey).find((v) => v.key === key);
  if (!original) return s;
  const rowEdits = { ...((s.edits || {})[key] || {}) };
  if (same(original.original[field], value)) delete rowEdits[field];
  else rowEdits[field] = value;
  const edits = { ...(s.edits || {}) };
  if (Object.keys(rowEdits).length) edits[key] = rowEdits;
  else delete edits[key];
  return finish(rows, { ...s, edits, cellErrors }, rowKey);
}

/** Adds an empty row (or one with the given values). */
export function addRow(rows, state, rowKey, values = {}) {
  const s = state || EMPTY_GRID_EDITS;
  const taken = new Set((s.added || []).map((a) => a.key));
  let n = (s.added || []).length + 1;
  while (taken.has(`new-${n}`)) n += 1;
  return finish(rows, { ...s, added: [...(s.added || []), { key: `new-${n}`, row: { ...values } }] }, rowKey);
}

/** Deletes a row; an added row is simply removed. Deleting a deleted row restores it. */
export function toggleDeleteRow(rows, state, rowKey, key) {
  const s = state || EMPTY_GRID_EDITS;
  if ((s.added || []).some((a) => a.key === key)) {
    return finish(rows, { ...s, added: s.added.filter((a) => a.key !== key) }, rowKey);
  }
  const deleted = (s.deleted || []).includes(key) ? s.deleted.filter((k) => k !== key) : [...(s.deleted || []), key];
  return finish(rows, { ...s, deleted }, rowKey);
}

/** Undoes all changes to one row. */
export function revertRow(rows, state, rowKey, key) {
  const s = state || EMPTY_GRID_EDITS;
  const edits = { ...(s.edits || {}) };
  delete edits[key];
  const cellErrors = { ...(s.cellErrors || {}) };
  delete cellErrors[key];
  return finish(
    rows,
    { ...s, edits, deleted: (s.deleted || []).filter((k) => k !== key), added: (s.added || []).filter((a) => a.key !== key), cellErrors },
    rowKey,
  );
}

/** Number of changed rows (added + modified + deleted). */
export function changeCount(state) {
  const c = (state && state.changes) || EMPTY_GRID_EDITS.changes;
  return c.added.length + c.modified.length + c.deleted.length;
}

/**
 * After a successful save, makes the saved changes part of the loaded rows: modified rows take their new values,
 * added rows join the rows, deleted rows leave. keys = the row keys that were saved (all changes when omitted).
 * Returns { rows, ...edit state } to store on the grid.
 */
export function commitRows(rows, state, rowKey, keys) {
  const s = state || EMPTY_GRID_EDITS;
  const saved = keys ? new Set(keys) : null;
  const isSaved = (key) => !saved || saved.has(key);
  const view = gridView(rows, s, rowKey);
  const nextRows = [];
  const keep = { edits: {}, added: [], deleted: [] };
  view.forEach((v) => {
    if (v.status === 'added') {
      if (isSaved(v.key)) nextRows.push(v.row);
      else keep.added.push({ key: v.key, row: v.row });
    } else if (v.status === 'deleted') {
      if (!isSaved(v.key)) {
        nextRows.push(v.original);
        keep.deleted.push(v.key);
      }
    } else if (v.status === 'modified') {
      if (isSaved(v.key)) nextRows.push(v.row);
      else {
        nextRows.push(v.original);
        keep.edits[v.key] = s.edits[v.key];
      }
    } else {
      nextRows.push(v.original);
    }
  });
  // Row keys based on position change when rows are added or removed; re-key what is kept.
  const rekey = (key) => {
    if (rowKey || !key.startsWith('#')) return key;
    const original = view.find((v) => v.key === key);
    const position = original ? nextRows.indexOf(original.original) : -1;
    return position >= 0 ? `#${position}` : key;
  };
  const edits = Object.fromEntries(Object.entries(keep.edits).map(([k, v]) => [rekey(k), v]));
  const next = { ...emptyGridEdits(), edits, added: keep.added, deleted: keep.deleted.map(rekey) };
  return { rows: nextRows, ...next, ...computeChanges(nextRows, next, rowKey) };
}
