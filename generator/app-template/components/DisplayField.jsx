import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { formatValue, splitStyle } from '../services/runtime';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';

/** Read-only labelled value (FR-CMP-013). */
export default function DisplayField({
  testID,
  label,
  value,
  format = 'text',
  prefix = '',
  suffix = '',
  emptyText = '—',
  icon,
  iconPosition = 'left',
  loading = false,
  error = null,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  onPress,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const hasValue = value !== null && value !== undefined && value !== '';
  const content = (
    <>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {loading ? (
        <ActivityIndicator size="small" color={theme.colors.primary} style={styles.loading} />
      ) : (
        <Text style={[styles.value, text, error ? styles.error : null]}>
          {error || (hasValue ? `${prefix}${formatValue(value, format)}${suffix}` : emptyText)}
        </Text>
      )}
    </>
  );
  // Optional icon (catalog "Icon (optional)"), drawn in the value's colour beside the label and value.
  const glyph = icon ? <Glyph name={icon} size={18} color={(text && text.color) || theme.colors.muted} /> : null;
  const body = (
    <View testID={testID} style={[styles.wrapper, glyph && styles.withIcon, glyph && iconPosition === 'right' && styles.iconRight, container]}>
      {glyph ? (
        <>
          <View style={styles.icon}>{glyph}</View>
          <View style={styles.content}>{content}</View>
        </>
      ) : (
        content
      )}
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

const styles = StyleSheet.create({
  wrapper: { paddingVertical: theme.spacing.sm, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  label: { fontSize: fs(12), color: theme.colors.muted, marginBottom: 2 },
  value: { fontSize: fs(16), color: theme.colors.text },
  error: { color: theme.colors.danger, fontSize: fs(14) },
  loading: { alignSelf: 'flex-start', marginVertical: 4 },
  withIcon: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.sm },
  iconRight: { flexDirection: 'row-reverse' },
  icon: { paddingTop: 2 },
  content: { flex: 1, minWidth: 0 },
});
