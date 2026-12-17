import { createElement, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { formatValue, splitStyle } from '../services/runtime';
import { addRow, cellValue, changeCount, commitRows, editCell, emptyGridEdits, gridView, revertRow, toggleDeleteRow } from '../services/gridState';
import { Glyph } from './Icon';

const DEFAULT_COLUMN_WIDTH = 140;
const STATUS_COLOR = { added: '#1f8a4c', modified: '#c77700', deleted: '#d6334a' };
const STATUS_TEXT = { added: 'New', modified: 'Changed', deleted: 'Deleted' };

/**
 * Editable data grid (FR-CMP-014): inline or row-form editing, per-row or batch save, change tracking
 * (added / modified / deleted rows) and per-cell validation messages. Edit state lives in the screen store
 * (see services/gridState.js); `onEdit(patch)` stores it. `onSave(event)` runs the grid's save action and
 * resolves true when it succeeded - only then are the saved changes committed to the rows.
 */
export default function EditableGrid({
  testID,
  columns = [],
  rows,
  loading = false,
  error = null,
  rowKey,
  editStyle = 'inline',
  saveMode = 'batch',
  edits,
  added,
  deleted,
  changes,
  cellErrors,
  emptyText = 'No records found.',
  enabled = true,
  style,
  onEdit,
  onSave,
  onCellChange,
  onRetry,
}) {
  const [saving, setSaving] = useState(null); // null | 'all' | rowKey
  const [form, setForm] = useState(null); // { key | null (new row), draft }
  const { container } = splitStyle(style);
  const state = {
    ...emptyGridEdits(),
    ...(edits ? { edits } : {}),
    ...(added ? { added } : {}),
    ...(deleted ? { deleted } : {}),
    ...(changes ? { changes } : {}),
    cellErrors: cellErrors || {},
  };
  const data = Array.isArray(rows) ? rows : [];
  const view = gridView(data, state, rowKey);
  const editableCols = columns.filter((c) => c.editable);
  const perRow = saveMode === 'perRow';
  const count = changeCount(state);
  const busy = saving !== null;

  const store = (next) => onEdit && onEdit(next);
  const setCell = (v, column, text) => {
    const value = cellValue(column, text);
    store(editCell(data, state, rowKey, v.key, column.field, value));
    if (onCellChange) onCellChange({ row: { ...v.row, [column.field]: value }, field: column.field, value, rowKey: v.key });
  };

  const save = async (key) => {
    if (!onSave || busy) return;
    const view0 = view.find((v) => v.key === key);
    let event;
    if (key) {
      const changeType = view0.status;
      event = { row: changeType === 'deleted' ? view0.original : view0.row, rowKey: key, changeType };
    } else {
      event = { changes: state.changes };
    }
    setSaving(key || 'all');
    try {
      const ok = await onSave(event);
      if (ok) store(commitRows(data, state, rowKey, key ? [key] : undefined));
    } finally {
      setSaving(null);
    }
  };

  const openForm = (v) => {
    if (!enabled) return;
    setForm({ key: v ? v.key : null, draft: { ...(v ? v.row : {}) } });
  };
  const applyForm = async () => {
    let next = state;
    let key = form.key;
    if (key === null) {
      next = addRow(data, next, rowKey, {});
      key = next.added[next.added.length - 1].key;
    }
    editableCols.forEach((col) => {
      next = editCell(data, next, rowKey, key, col.field, cellValue(col, form.draft[col.field]));
    });
    store(next);
    setForm(null);
  };

  const editor = (v, col, value, onChangeValue, errorText) => {
    const label = `${col.header || col.field}${v ? ` row ${v.index + 1}` : ''}`;
    if (col.type === 'boolean') {
      return <Switch value={value === true || value === 'true'} onValueChange={onChangeValue} disabled={!enabled} accessibilityLabel={label} />;
    }
    if (col.type === 'date' && Platform.OS === 'web') {
      return createElement('input', {
        type: 'date',
        'aria-label': label,
        value: value == null ? '' : String(value).slice(0, 10),
        disabled: !enabled,
        onChange: (e) => onChangeValue(e.target.value),
        style: { ...domInput, borderColor: errorText ? theme.colors.danger : theme.colors.border },
      });
    }
    return (
      <TextInput
        accessibilityLabel={label}
        value={value == null ? '' : String(value)}
        onChangeText={onChangeValue}
        editable={enabled}
        placeholder={col.type === 'date' ? 'yyyy-MM-dd' : undefined}
        placeholderTextColor={theme.colors.muted}
        keyboardType={col.type === 'number' || col.type === 'currency' ? 'numeric' : 'default'}
        style={[styles.input, errorText && styles.inputInvalid]}
      />
    );
  };

  const rowButtons = (v) => {
    const changed = v.status !== null;
    return (
      <View style={styles.rowButtons}>
        {editStyle === 'rowForm' && v.status !== 'deleted' ? (
          <IconButton icon="pencil" label={`Edit row ${v.index + 1}`} onPress={() => openForm(v)} disabled={!enabled || busy} />
        ) : null}
        {perRow && changed && onSave ? (
          saving === v.key ? (
            <ActivityIndicator size="small" color={theme.colors.primary} />
          ) : (
            <IconButton icon="check-lg" label={`Save row ${v.index + 1}`} onPress={() => save(v.key)} disabled={!enabled || busy} primary />
          )
        ) : null}
        {changed && v.status !== 'added' ? (
          <IconButton
            icon="arrow-counterclockwise"
            label={`Undo row ${v.index + 1}`}
            onPress={() => store(revertRow(data, state, rowKey, v.key))}
            disabled={busy}
          />
        ) : null}
        {v.status !== 'deleted' ? (
          <IconButton
            icon="trash"
            label={`Delete row ${v.index + 1}`}
            onPress={() => store(toggleDeleteRow(data, state, rowKey, v.key))}
            disabled={!enabled || busy}
            danger
          />
        ) : null}
      </View>
    );
  };

  return (
    <View testID={testID} style={[styles.wrapper, container]}>
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          {onRetry ? (
            <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.table}>
          <View style={[styles.row, styles.headerRow]}>
            <View style={styles.statusCell} />
            {columns.map((col) => (
              <Text key={col.field} style={[styles.cell, styles.headerCell, columnWidth(col)]} numberOfLines={1}>
                {col.header || col.field}
                {col.editable && col.required ? <Text style={{ color: theme.colors.danger }}> *</Text> : null}
              </Text>
            ))}
            <View style={styles.buttonsCell} />
          </View>
          {view.map((v) => {
            const errors = state.cellErrors[v.key] || {};
            const deletedRow = v.status === 'deleted';
            return (
              <View
                key={v.key}
                style={[styles.row, v.index % 2 === 1 && styles.altRow, deletedRow && styles.deletedRow]}
                testID={testID ? `${testID}-row-${v.index}` : undefined}
              >
                <View style={styles.statusCell}>
                  {v.status ? (
                    <View accessibilityLabel={STATUS_TEXT[v.status]} style={[styles.statusBar, { backgroundColor: STATUS_COLOR[v.status] }]} />
                  ) : null}
                </View>
                {columns.map((col) => {
                  const value = v.row[col.field];
                  const errorText = errors[col.field];
                  const inlineEdit = editStyle !== 'rowForm' && col.editable && !deletedRow;
                  return (
                    <View key={col.field} style={[styles.cellBox, columnWidth(col)]}>
                      {inlineEdit ? (
                        editor(v, col, value, (text) => setCell(v, col, text), errorText)
                      ) : (
                        <Text style={[styles.cellText, deletedRow && styles.strike]} numberOfLines={1}>
                          {formatValue(value, col.type, col.format)}
                        </Text>
                      )}
                      {errorText ? <Text style={styles.cellError}>{errorText}</Text> : null}
                    </View>
                  );
                })}
                <View style={styles.buttonsCell}>{rowButtons(v)}</View>
              </View>
            );
          })}
        </View>
      </ScrollView>
      {loading ? <ActivityIndicator style={styles.loading} color={theme.colors.primary} /> : null}
      {!loading && !error && view.length === 0 ? <Text style={styles.empty}>{emptyText}</Text> : null}

      {form ? (
        <View style={styles.form} accessibilityLabel={form.key === null ? 'New row' : 'Edit row'}>
          <Text style={styles.formTitle}>{form.key === null ? 'New row' : 'Edit row'}</Text>
          {editableCols.map((col) => (
            <View key={col.field} style={styles.formField}>
              <Text style={styles.formLabel}>
                {col.header || col.field}
                {col.required ? <Text style={{ color: theme.colors.danger }}> *</Text> : null}
              </Text>
              {editor(null, col, form.draft[col.field], (text) => setForm({ ...form, draft: { ...form.draft, [col.field]: text } }))}
            </View>
          ))}
          <View style={styles.formButtons}>
            <Pressable accessibilityRole="button" onPress={() => setForm(null)} style={[styles.footerButton, styles.secondary]}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={applyForm} style={[styles.footerButton, styles.primary]}>
              <Text style={styles.primaryText}>Apply</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          disabled={!enabled || busy}
          onPress={() => (editStyle === 'rowForm' ? openForm(null) : store(addRow(data, state, rowKey, {})))}
          style={[styles.footerButton, styles.secondary, (!enabled || busy) && styles.disabled]}
        >
          <Glyph name="plus-lg" size={14} color={theme.colors.primary} />
          <Text style={styles.addText}>Add row</Text>
        </Pressable>
        {!perRow && count > 0 ? (
          <View style={styles.batch}>
            <Text style={styles.count} accessibilityLiveRegion="polite">
              {count} change{count === 1 ? '' : 's'}
            </Text>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => store(emptyGridEdits())} style={[styles.footerButton, styles.secondary]}>
              <Text style={styles.secondaryText}>Discard</Text>
            </Pressable>
            {onSave ? (
              <Pressable
                accessibilityRole="button"
                disabled={!enabled || busy}
                onPress={() => save(null)}
                style={[styles.footerButton, styles.primary, busy && styles.disabled]}
              >
                {saving === 'all' ? <ActivityIndicator size="small" color="#ffffff" /> : <Text style={styles.primaryText}>Save changes</Text>}
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function IconButton({ icon, label, onPress, disabled, primary, danger }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.iconButton, primary && styles.iconPrimary, pressed && { opacity: 0.7 }, disabled && styles.disabled]}
    >
      <Glyph name={icon} size={14} color={primary ? '#ffffff' : danger ? theme.colors.danger : theme.colors.primary} />
    </Pressable>
  );
}

function columnWidth(col) {
  return col.width ? { width: col.width } : { minWidth: DEFAULT_COLUMN_WIDTH, flexBasis: DEFAULT_COLUMN_WIDTH, flexGrow: 1 };
}

const domInput = {
  boxSizing: 'border-box',
  width: '100%',
  minHeight: 36,
  border: `1px solid ${theme.colors.border}`,
  borderRadius: 6,
  padding: '0 8px',
  fontSize: fs(14),
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif", // same font as React Native Web text
  color: theme.colors.text,
  backgroundColor: theme.colors.surface,
};

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
    marginVertical: theme.spacing.sm,
  },
  scrollContent: { flexGrow: 1 },
  table: { flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: 1, borderBottomColor: theme.colors.border, minHeight: 48 },
  headerRow: { backgroundColor: theme.colors.primarySoft, alignItems: 'center', minHeight: 40 },
  altRow: { backgroundColor: theme.colors.altRow },
  deletedRow: { opacity: 0.6 },
  statusCell: { width: 6 },
  statusBar: { flex: 1, width: 4 },
  cell: { paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.sm },
  headerCell: { fontWeight: '600', color: theme.colors.heading, fontSize: fs(13) },
  cellBox: { paddingHorizontal: 6, paddingVertical: 6, justifyContent: 'center' },
  cellText: { color: theme.colors.text, fontSize: fs(14), paddingHorizontal: 2 },
  strike: { textDecorationLine: 'line-through' },
  input: {
    minHeight: 36,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 6,
    paddingHorizontal: 8,
    fontSize: fs(14),
    color: theme.colors.text,
    backgroundColor: theme.colors.surface,
  },
  inputInvalid: { borderColor: theme.colors.danger, backgroundColor: theme.colors.dangerSoft },
  cellError: { color: theme.colors.danger, fontSize: fs(11), marginTop: 2 },
  buttonsCell: { width: 120, justifyContent: 'center', paddingRight: 6 },
  rowButtons: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 4 },
  iconButton: { width: 28, height: 28, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primarySoft },
  iconPrimary: { backgroundColor: theme.colors.primary },
  disabled: { opacity: 0.45 },
  loading: { padding: theme.spacing.md },
  empty: { padding: theme.spacing.md, textAlign: 'center', color: theme.colors.muted },
  errorBox: {
    padding: theme.spacing.md,
    backgroundColor: theme.colors.dangerSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  errorText: { color: theme.colors.danger, flex: 1, marginRight: theme.spacing.sm },
  retry: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 6, backgroundColor: theme.colors.danger },
  retryText: { color: '#ffffff', fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: theme.spacing.sm },
  batch: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  count: { color: theme.colors.muted, fontSize: fs(13), fontWeight: '600' },
  footerButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 14, borderRadius: theme.radius, minHeight: 36 },
  primary: { backgroundColor: theme.colors.primary },
  primaryText: { color: '#ffffff', fontWeight: '600', fontSize: fs(14) },
  secondary: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
  secondaryText: { color: theme.colors.text, fontWeight: '600', fontSize: fs(14) },
  addText: { color: theme.colors.primary, fontWeight: '600', fontSize: fs(14) },
  form: { borderTopWidth: 1, borderTopColor: theme.colors.border, padding: theme.spacing.md, backgroundColor: theme.colors.altRow },
  formTitle: { fontWeight: '700', color: theme.colors.heading, fontSize: fs(15), marginBottom: theme.spacing.sm },
  formField: { marginBottom: theme.spacing.sm },
  formLabel: { fontSize: fs(13), fontWeight: '600', color: theme.colors.heading, marginBottom: 4 },
  formButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
});
