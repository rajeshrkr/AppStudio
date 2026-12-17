import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { normalizeItems, splitStyle } from '../services/runtime';
import FieldFrame from './FieldFrame';
import { useVisibility } from './useVisibility';

/** Multi-select Chips: tap chips to pick several options. `value` is an array of option values. */
export default function ChipSelect({
  testID,
  label,
  items,
  valueField = 'value',
  displayField = 'label',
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
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const list = useMemo(() => normalizeItems(items, valueField, displayField), [items, valueField, displayField]);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const selected = Array.isArray(value) ? value.map(String) : [];
  const disabled = !enabled || readOnly;
  const full = Boolean(maxSelections) && selected.length >= maxSelections;

  const toggle = (item) => {
    if (disabled || !onChange) return;
    const key = String(item.value);
    const isOn = selected.includes(key);
    if (!isOn && full) return;
    const next = list.filter((i) => (String(i.value) === key ? !isOn : selected.includes(String(i.value))));
    onChange(
      next.map((i) => i.value),
      next.map((i) => i.raw),
    );
  };

  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <View testID={testID} style={[styles.wrap, container]} accessibilityRole="list">
        {list.map((item) => {
          const on = selected.includes(String(item.value));
          const blocked = disabled || (!on && full);
          return (
            <Pressable
              key={String(item.value)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: blocked }}
              onPress={() => toggle(item)}
              style={[styles.chip, on && styles.chipOn, error && !on && styles.chipInvalid, blocked && !on && styles.chipBlocked]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {on ? '✓ ' : ''}
                {item.label}
              </Text>
            </Pressable>
          );
        })}
        {list.length === 0 ? <Text style={styles.empty}>No options</Text> : null}
      </View>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 14,
    backgroundColor: theme.colors.surface,
    minHeight: 36,
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  chipInvalid: { borderColor: theme.colors.danger },
  chipBlocked: { opacity: 0.5 },
  chipText: { fontSize: fs(14), color: theme.colors.text },
  chipTextOn: { color: '#ffffff', fontWeight: '600' },
  empty: { color: theme.colors.muted, fontSize: fs(13) },
});
