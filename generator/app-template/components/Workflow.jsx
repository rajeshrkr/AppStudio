import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useVisibility } from './useVisibility';
import { splitStyle } from '../services/runtime';
import { fs } from '../theme/theme';

/** Generic, data-driven workflow trail. No approval-specific fields or SQL logic. */
export default function Workflow({ testID, rows = [], nameField = 'name', statusField = 'status', updatedTimeField = 'updtime', orderField = 'orderno', title = '', emptyText = 'No workflow history', showOrder = true, visible = true, responsive = 'all', layoutWidth, style, onItemPress }) {
  const shown = useVisibility(visible, responsive, layoutWidth);
  const { container } = splitStyle(style);
  if (!shown) return null;
  const items = Array.isArray(rows) ? rows : [];
  const ordered = items.map((row, index) => ({ row, index })).sort((a,b) => {
    const x = Number(a.row?.[orderField]); const y = Number(b.row?.[orderField]);
    return Number.isFinite(x) && Number.isFinite(y) ? x - y || a.index - b.index : a.index - b.index;
  });
  const display = (v) => v == null ? '' : String(v);
  return (
    <View testID={testID} style={[styles.wrapper, container]}>
      {title ? <Text style={styles.heading}>{title}</Text> : null}
      <FlatList nestedScrollEnabled data={ordered} keyExtractor={(item) => `${display(item.row?.[orderField])}-${item.index}`} ListEmptyComponent={<Text style={styles.muted}>{emptyText}</Text>}
        renderItem={({ item, index }) => {
          const { row } = item;
          const content = <View style={styles.line}>
            <View style={styles.track}><View style={styles.dot}><Text style={styles.number}>{showOrder ? display(row?.[orderField] ?? index + 1) : '•'}</Text></View>{index < ordered.length - 1 ? <View style={styles.connector} /> : null}</View>
            <View style={styles.detail}><Text style={styles.status}>{display(row?.[statusField])}</Text><Text style={styles.name}>{display(row?.[nameField])}</Text><Text style={styles.time}>{display(row?.[updatedTimeField])}</Text></View>
          </View>;
          return onItemPress ? <Pressable accessibilityRole="button" onPress={() => onItemPress({ row, index: item.index })}>{content}</Pressable> : <View>{content}</View>;
        }} />
    </View>
  );
}
const styles = StyleSheet.create({ wrapper: { width: '100%', paddingVertical: 6 }, heading: { fontSize: fs(17), fontWeight: '600', marginBottom: 14, color: '#1f2937' }, line: { flexDirection: 'row', minHeight: 94 }, track: { width: 52, alignItems: 'center' }, dot: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#14b86f', alignItems: 'center', justifyContent: 'center' }, number: { color: '#fff', fontSize: fs(16), fontWeight: '600' }, connector: { flex: 1, width: 2, backgroundColor: '#d1d5db', marginVertical: 6 }, detail: { flex: 1, paddingBottom: 22, paddingLeft: 6 }, status: { color: '#15a76b', fontWeight: '600', fontSize: fs(15), marginBottom: 4 }, name: { color: '#294f86', fontSize: fs(15), fontWeight: '500', marginBottom: 6 }, time: { color: '#64748b', fontSize: fs(13) }, muted: { color: '#64748b', padding: 12 } });
