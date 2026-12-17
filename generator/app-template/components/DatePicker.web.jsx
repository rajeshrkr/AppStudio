import { createElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import FieldFrame from './FieldFrame';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';

const INPUT_TYPE = { date: 'date', time: 'time', datetime: 'datetime-local' };
const pad = (n) => String(n).padStart(2, '0');
const todayFor = (mode) => {
  const d = new Date();
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return mode === 'time' ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : mode === 'datetime' ? `${day}T00:00` : day;
};

/**
 * Date / time picker for web builds and the Studio browser preview: the browser's own date input.
 * Same props and the same ISO value as DatePicker.jsx (Android), so actions behave identically.
 */
export default function DatePicker({
  testID,
  label,
  value,
  mode = 'date',
  min,
  max,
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
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const editable = enabled && !readOnly;
  const bound = (b) => (b === 'today' ? todayFor(mode) : b || undefined);
  const input = createElement('input', {
    type: INPUT_TYPE[mode] || 'date',
    'data-testid': testID,
    'aria-label': label || 'Date',
    'aria-invalid': error ? 'true' : undefined,
    value: value || '',
    min: mode === 'time' ? undefined : bound(min),
    max: mode === 'time' ? undefined : bound(max),
    disabled: !editable,
    onChange: (e) => onChange && onChange(e.target.value || null),
    style: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      boxSizing: 'border-box',
      border: `1px solid ${error ? theme.colors.danger : theme.colors.border}`,
      borderRadius: theme.radius,
      padding: `0 ${theme.spacing.md}px`,
      fontSize: fs(15),
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif", // same font as React Native Web text
      color: theme.colors.text,
      backgroundColor: editable ? theme.colors.surface : theme.colors.altRow,
      ...container,
      ...text,
    },
  });
  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <View style={styles.row}>
        {input}
        {value && !required && editable ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label || 'date'}`} onPress={() => onChange && onChange(null)} style={styles.clear}>
            <Glyph name="x-circle-fill" size={16} color={theme.colors.muted} />
          </Pressable>
        ) : null}
      </View>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  clear: { padding: 8 },
});
