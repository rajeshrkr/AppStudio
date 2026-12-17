import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { formatValue, splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';
import EditableGrid from './EditableGrid';

const DEFAULT_COLUMN_WIDTH = 120;
const ACTION_COLUMN_WIDTH = 72;

/**
 * Data grid (FR-CMP-014). mode "readOnly" (below) or "editable" (EditableGrid.jsx).
 * Props: columns [{ field, header, width, type, format, editable, required, min, max, maxLength, pattern }], rows,
 * loading, error, paging { pageSize }, rowActions [{ key, label }], onRowSelect({ row, index }),
 * onRowAction({ row, index, action }), onRetry.
 */
export default function DataGrid(props) {
  const { rows, onLoad } = props;
  const firstRows = useRef(rows);
  // onLoad: rows arrived (from a data source, or a save that committed changes). Not fired for the initial empty list.
  useEffect(() => {
    if (rows === firstRows.current) return;
    firstRows.current = rows;
    if (onLoad && Array.isArray(rows)) onLoad({ rowCount: rows.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);
  const show = useVisibility(props.visible, props.responsive, props.layoutWidth);
  if (!show) return null;
  if (props.mode === 'editable') return <EditableGrid {...props} />;
  return <ReadOnlyGrid {...props} />;
}

function ReadOnlyGrid({
  testID,
  columns = [],
  rows,
  loading = false,
  error = null,
  paging,
  rowActions = [],
  rowKey,
  emptyText = 'No records found.',
  style,
  onRowSelect,
  onRowAction,
  onRetry,
}) {
  const pageSize = paging && paging.pageSize ? paging.pageSize : 0;
  const [shown, setShown] = useState(pageSize || Number.MAX_SAFE_INTEGER);
  const { container } = splitStyle(style);

  const data = Array.isArray(rows) ? rows : [];
  const visibleRows = data.slice(0, shown);
  const hasActions = rowActions.length > 0 && Boolean(onRowAction);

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
            {columns.map((col) => (
              <Text key={col.field} style={[styles.cell, styles.headerCell, columnWidth(col)]} numberOfLines={1}>
                {col.header || col.field}
              </Text>
            ))}
            {hasActions ? <View style={{ width: ACTION_COLUMN_WIDTH }} /> : null}
          </View>
          {visibleRows.map((row, index) => (
            <Pressable
              key={rowKey && row[rowKey] != null ? String(row[rowKey]) : String(index)}
              onPress={onRowSelect ? () => onRowSelect({ row, index }) : undefined}
              style={({ pressed }) => [styles.row, index % 2 === 1 && styles.altRow, pressed && onRowSelect && styles.pressedRow]}
            >
              {columns.map((col) => (
                <Text key={col.field} style={[styles.cell, columnWidth(col)]} numberOfLines={1}>
                  {formatValue(row[col.field], col.type, col.format)}
                </Text>
              ))}
              {hasActions ? (
                <View style={[styles.actions, { width: ACTION_COLUMN_WIDTH }]}>
                  {rowActions.map((action) => (
                    <Pressable
                      key={action.key}
                      accessibilityRole="button"
                      accessibilityLabel={action.label || action.key}
                      onPress={() => onRowAction({ row, index, action: action.key })}
                      style={styles.actionButton}
                    >
                      <Text style={styles.actionText}>{action.label || action.key}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
      </ScrollView>
      {loading ? <ActivityIndicator style={styles.loading} color={theme.colors.primary} /> : null}
      {!loading && !error && data.length === 0 ? <Text style={styles.empty}>{emptyText}</Text> : null}
      {data.length > visibleRows.length ? (
        <Pressable accessibilityRole="button" onPress={() => setShown(shown + pageSize)} style={styles.more}>
          <Text style={styles.moreText}>Show more ({data.length - visibleRows.length})</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Fixed width when the design sets one; otherwise at least the default width, growing to fill the grid. */
function columnWidth(col) {
  return col.width ? { width: col.width } : { minWidth: DEFAULT_COLUMN_WIDTH, flexBasis: DEFAULT_COLUMN_WIDTH, flexGrow: 1 };
}

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1 },
  table: { flexGrow: 1 },
  wrapper: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
    marginVertical: theme.spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: theme.colors.border, minHeight: 44 },
  headerRow: { backgroundColor: theme.colors.primarySoft },
  altRow: { backgroundColor: theme.colors.altRow },
  pressedRow: { backgroundColor: theme.colors.primarySoft },
  cell: { paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.sm, color: theme.colors.text, fontSize: fs(14) },
  headerCell: { fontWeight: '600', color: theme.colors.heading, fontSize: fs(13) },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', paddingRight: theme.spacing.sm },
  actionButton: { paddingVertical: 6, paddingHorizontal: 8, borderRadius: 6, backgroundColor: theme.colors.primarySoft },
  actionText: { color: theme.colors.primary, fontWeight: '600', fontSize: fs(13) },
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
  more: { padding: theme.spacing.md, alignItems: 'center' },
  moreText: { color: theme.colors.primary, fontWeight: '600' },
});
