import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { normalizeItems, splitStyle } from '../services/runtime';
import FieldFrame from './FieldFrame';
import { useVisibility } from './useVisibility';

/** Radio Button group (CR-002): one choice from static or bound options, vertical or horizontal. */
export default function RadioGroup({
  testID,
  label,
  options,
  valueField = 'value',
  displayField = 'label',
  direction = 'vertical',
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
  const items = useMemo(() => normalizeItems(options, valueField, displayField), [options, valueField, displayField]);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const disabled = !enabled || readOnly || !onChange;
  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <View testID={testID} accessibilityRole="radiogroup" style={[direction === 'horizontal' ? styles.horizontal : styles.vertical, container]}>
        {items.length === 0 ? <Text style={styles.empty}>No options.</Text> : null}
        {items.map((item, index) => {
          const on = value !== null && value !== undefined && String(value) === String(item.value);
          return (
            <Pressable
              key={`${String(item.value)}-${index}`}
              accessibilityRole="radio"
              aria-checked={on}
              aria-disabled={disabled}
              onPress={() => !disabled && onChange(item.value, item.raw)}
              style={styles.option}
            >
              <View style={[styles.circle, on && styles.circleOn, error && styles.invalid]}>{on ? <View style={styles.dot} /> : null}</View>
              <Text style={[styles.text, text]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  vertical: { flexDirection: 'column' },
  horizontal: { flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.spacing.lg },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  circle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
  },
  circleOn: { borderColor: theme.colors.primary },
  invalid: { borderColor: theme.colors.danger },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.primary },
  text: { fontSize: fs(15), color: theme.colors.text },
  empty: { color: theme.colors.muted, fontSize: fs(13) },
});
