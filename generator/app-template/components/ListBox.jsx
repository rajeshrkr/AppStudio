import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { normalizeItems, splitStyle } from '../services/runtime';
import FieldFrame from './FieldFrame';
import { useVisibility } from './useVisibility';

/**
 * List Box (FR-CMP-021): single or multiple selection. `value` is a single value or an array (multiple).
 */
export default function ListBox({
  testID,
  label,
  items,
  valueField = 'value',
  displayField = 'label',
  selection = 'single',
  maxSelections,
  value,
  required = false,
  readOnly = false,
  helpText,
  error = null,
  visible = true,
  enabled = true,
  responsive = 'all',
  layoutWidth,
  style,
  onChange,
  onItemPress,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const list = useMemo(() => normalizeItems(items, valueField, displayField), [items, valueField, displayField]);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const multiple = selection === 'multiple';
  const selected = multiple ? (Array.isArray(value) ? value.map(String) : []) : value == null ? [] : [String(value)];
  const disabled = !enabled || readOnly;

  const toggle = (item) => {
    if (onItemPress) onItemPress({ item: item.raw });
    if (disabled || !onChange) return;
    const key = String(item.value);
    if (!multiple) {
      onChange(item.value, item.raw);
      return;
    }
    const isOn = selected.includes(key);
    if (!isOn && maxSelections && selected.length >= maxSelections) return;
    const next = isOn
      ? list.filter((i) => selected.includes(String(i.value)) && String(i.value) !== key)
      : list.filter((i) => selected.includes(String(i.value)) || String(i.value) === key);
    onChange(
      next.map((i) => i.value),
      next.map((i) => i.raw),
    );
  };

  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <View testID={testID} style={[styles.box, error && styles.invalid, container]} accessibilityRole="list">
        {list.length === 0 ? <Text style={styles.empty}>No items.</Text> : null}
        {list.map((item, index) => {
          const on = selected.includes(String(item.value));
          return (
            <Pressable
              key={`${String(item.value)}-${index}`}
              accessibilityRole={multiple ? 'checkbox' : 'radio'}
              aria-checked={on}
              aria-disabled={disabled}
              onPress={() => toggle(item)}
              style={({ pressed }) => [styles.item, index > 0 && styles.divider, (on || pressed) && styles.itemOn]}
            >
              <View style={[multiple ? styles.checkbox : styles.radio, on && styles.markOn]}>
                {on ? <Text style={styles.markText}>{multiple ? '✓' : '●'}</Text> : null}
              </View>
              <Text style={[styles.itemText, on && styles.itemTextOn, text]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius, backgroundColor: theme.colors.surface, overflow: 'hidden' },
  invalid: { borderColor: theme.colors.danger },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: theme.spacing.md, gap: theme.spacing.sm },
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  itemOn: { backgroundColor: theme.colors.primarySoft },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, borderColor: theme.colors.muted, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: theme.colors.muted, alignItems: 'center', justifyContent: 'center' },
  markOn: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary },
  markText: { color: '#ffffff', fontSize: fs(11), fontWeight: '700' },
  itemText: { fontSize: fs(15), color: theme.colors.text, flex: 1 },
  itemTextOn: { color: theme.colors.primary, fontWeight: '600' },
  empty: { padding: theme.spacing.md, color: theme.colors.muted },
});
