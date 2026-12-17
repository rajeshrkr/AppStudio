import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import FieldFrame from './FieldFrame';
import { componentLayout } from './responsiveDesign';
import { useVisibility } from './useVisibility';

/** Checkbox (CR-002): a true / false input with a caption. */
export default function Checkbox({
  testID,
  label,
  text,
  value = false,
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
  const { container, text: textStyle } = splitStyle(style);
  const on = value === true;
  const disabled = !enabled || readOnly || !onChange;
  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={textStyle}>
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        aria-checked={on}
        aria-disabled={disabled}
        disabled={disabled}
        accessibilityLabel={text || label || 'Checkbox'}
        onPress={() => !disabled && onChange(!on)}
        style={[styles.row, container]}
      >
        <View style={[styles.box, on && styles.boxOn, error && styles.invalid]}>{on ? <Text style={styles.mark}>✓</Text> : null}</View>
        {text ? <Text style={[styles.caption, !enabled && styles.muted, textStyle]}>{text}</Text> : null}
      </Pressable>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', ...componentLayout.touchRow },
  box: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: theme.spacing.sm,
  },
  boxOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  invalid: { borderColor: theme.colors.danger },
  mark: { color: '#ffffff', fontSize: fs(14), fontWeight: '700', lineHeight: 16 },
  caption: { fontSize: fs(15), color: theme.colors.text, flexShrink: 1 },
  muted: { color: theme.colors.muted },
});
