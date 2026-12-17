import { StyleSheet, View } from 'react-native';
import { theme } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { TABLET_BREAKPOINT, useLayoutWidth, useVisibility } from './useVisibility';

const GAPS = { none: 0, sm: theme.spacing.sm, md: theme.spacing.md, lg: theme.spacing.lg };

/**
 * 1-4 column layout (FR-CMP-017). `slots` is an array with one element per column.
 * On phones (< 600 dp) columns stack vertically unless phone = "keep".
 */
export default function Columns({ testID, slots = [], gap = 'md', widths, phone = 'stack', visible = true, responsive = 'all', layoutWidth, style }) {
  const width = useLayoutWidth(layoutWidth);
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container } = splitStyle(style);
  const stacked = phone === 'stack' && width < TABLET_BREAKPOINT;
  const spacing = GAPS[gap] ?? GAPS.md;
  return (
    <View testID={testID} style={[styles.row, stacked && styles.stacked, { gap: spacing }, container]}>
      {slots.map((slot, index) => (
        <View key={String(index)} style={stacked ? styles.full : { flex: widths && widths[index] ? widths[index] : 1, minWidth: 0 }}>
          {slot}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginVertical: theme.spacing.xs },
  stacked: { flexDirection: 'column' },
  full: { alignSelf: 'stretch' },
});
