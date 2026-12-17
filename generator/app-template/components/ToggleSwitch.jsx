import { StyleSheet, Switch, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import FieldFrame from './FieldFrame';
import { useVisibility } from './useVisibility';

/** Switch / Toggle (CR-002): on / off input with an optional caption and on/off texts. */
export default function ToggleSwitch({
  testID,
  label,
  text,
  onText,
  offText,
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
  const state = on ? onText : offText;
  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={textStyle}>
      <View style={[styles.row, container]}>
        {text ? <Text style={[styles.caption, textStyle]}>{text}</Text> : null}
        {state ? <Text style={[styles.state, on && styles.stateOn]}>{state}</Text> : null}
        <Switch
          testID={testID}
          value={on}
          disabled={!enabled || readOnly || !onChange}
          onValueChange={(next) => onChange && onChange(next)}
          trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
          thumbColor="#ffffff"
          aria-checked={on}
        />
      </View>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 40, gap: theme.spacing.sm },
  caption: { flex: 1, fontSize: fs(15), color: theme.colors.text },
  state: { fontSize: fs(13), color: theme.colors.muted },
  stateOn: { color: theme.colors.primary, fontWeight: '600' },
});
