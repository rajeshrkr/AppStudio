import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { getPath, splitStyle } from '../services/runtime';
import StatusBadge from './StatusBadge';
import { useVisibility } from './useVisibility';

/**
 * List / Card List: one card (or list row) per data row, with title, subtitle, description, a status badge,
 * right-hand text and an optional image. Rows come from a data source (static design rows on the canvas).
 */
export default function CardList({
  testID,
  rows = [],
  title = '',
  titleField = 'title',
  subtitleField = 'subtitle',
  descriptionField,
  statusField = 'status',
  rightField,
  imageField,
  keyField = 'id',
  layout = 'card',
  showChevron = true,
  emptyText = 'No items',
  loading = false,
  error = null,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  onItemPress,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container } = splitStyle(style);
  const items = Array.isArray(rows) ? rows : [];
  const field = (row, key) => {
    if (!key) return '';
    const v = getPath(row, key);
    return v == null ? '' : String(v);
  };
  const card = layout !== 'list';
  return (
    <View testID={testID} style={[styles.wrapper, container]}>
      {title ? <Text style={styles.heading}>{title}</Text> : null}
      {error ? <Text style={styles.error}>{typeof error === 'string' ? error : 'Could not load the list.'}</Text> : null}
      <FlatList
        nestedScrollEnabled
        scrollEnabled={false}
        data={items}
        keyExtractor={(row, index) => `${field(row, keyField) || 'row'}-${index}`}
        ListEmptyComponent={<Text style={styles.muted}>{loading ? 'Loading…' : emptyText}</Text>}
        renderItem={({ item: row, index }) => {
          const status = field(row, statusField);
          const right = field(row, rightField);
          const description = field(row, descriptionField);
          const image = field(row, imageField);
          const content = (
            <View style={[styles.item, card ? styles.card : styles.row, !card && index === items.length - 1 && styles.lastRow]}>
              {image ? <Image source={{ uri: image }} style={card ? styles.imageCard : styles.image} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
              <View style={styles.body}>
                <View style={styles.titleLine}>
                  <Text style={styles.title} numberOfLines={2}>
                    {field(row, titleField)}
                  </Text>
                  {right ? <Text style={styles.right}>{right}</Text> : null}
                </View>
                {field(row, subtitleField) ? (
                  <Text style={styles.subtitle} numberOfLines={1}>
                    {field(row, subtitleField)}
                  </Text>
                ) : null}
                {description ? (
                  <Text style={styles.description} numberOfLines={2}>
                    {description}
                  </Text>
                ) : null}
                {status ? <StatusBadge value={status} size="sm" /> : null}
              </View>
              {showChevron && onItemPress ? <Text style={styles.chevron}>›</Text> : null}
            </View>
          );
          return onItemPress ? (
            <Pressable accessibilityRole="button" onPress={() => onItemPress({ row, index })}>
              {content}
            </Pressable>
          ) : (
            content
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { width: '100%', marginVertical: theme.spacing.sm },
  heading: {
    fontSize: fs(17),
    fontWeight: '600',
    color: theme.colors.heading,
    marginBottom: theme.spacing.sm,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  card: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  row: {
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  lastRow: { borderBottomWidth: 0 },
  image: {
    width: 48,
    height: 48,
    borderRadius: 6,
    backgroundColor: theme.colors.altRow,
  },
  // Card layout: a landscape thumbnail (food, products, places) that keeps covers and photos recognisable.
  imageCard: {
    width: 88,
    height: 66,
    borderRadius: Math.max(6, Number(theme.radius) || 6),
    backgroundColor: theme.colors.altRow,
  },
  body: { flex: 1, minWidth: 0, gap: 2 },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.sm,
  },
  title: {
    flex: 1,
    fontSize: fs(15),
    fontWeight: '600',
    color: theme.colors.heading,
  },
  right: { fontSize: fs(14), fontWeight: '600', color: theme.colors.text },
  subtitle: { fontSize: fs(13), color: theme.colors.muted },
  description: { fontSize: fs(13), color: theme.colors.text, marginTop: 2 },
  chevron: { fontSize: fs(24), color: theme.colors.muted, paddingLeft: 4 },
  muted: {
    color: theme.colors.muted,
    padding: theme.spacing.md,
    textAlign: 'center',
  },
  error: { color: theme.colors.danger, marginBottom: theme.spacing.sm },
});
