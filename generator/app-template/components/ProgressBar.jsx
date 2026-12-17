import { StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';

/** Progress Bar (CR-002): value out of max, shown as a bar with an optional percent / value text. */
export default function ProgressBar({
  testID,
  label,
  value = 0,
  max = 100,
  showValue = true,
  format = 'percent',
  barColor,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const m = Number(max) > 0 ? Number(max) : 100;
  const v = Math.min(Math.max(Number(value) || 0, 0), m);
  const pct = (v / m) * 100;
  const valueText = format === 'value' ? `${v.toLocaleString()} / ${m.toLocaleString()}` : `${Math.round(pct)}%`;
  return (
    <View testID={testID} style={[styles.wrapper, container]} accessibilityRole="progressbar" aria-valuemin={0} aria-valuemax={m} aria-valuenow={v}>
      {label || showValue ? (
        <View style={styles.head}>
          <Text style={[styles.label, text]}>{label}</Text>
          {showValue ? <Text style={[styles.value, text.color ? { color: text.color } : null]}>{valueText}</Text> : null}
        </View>
      ) : null}
      <View style={styles.track}>
        <View style={[styles.bar, { width: `${pct}%`, backgroundColor: barColor || theme.colors.primary }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginVertical: theme.spacing.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  label: { fontSize: fs(13), fontWeight: '600', color: theme.colors.heading },
  value: { fontSize: fs(13), color: theme.colors.muted },
  track: { height: 10, borderRadius: 5, backgroundColor: theme.colors.primarySoft, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: 5 },
});
