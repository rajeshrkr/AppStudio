import { StyleSheet, View } from 'react-native';
import { theme } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';
import DockLayout, { hasDock } from './DockLayout';

const JUSTIFY = { start: 'flex-start', center: 'center', end: 'flex-end', 'space-between': 'space-between', 'space-around': 'space-around' };
const ALIGN = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' };

/**
 * Layout container (FR-CMP-015). `border` gives a card look; design style can override everything.
 * Increment 78:
 * - dock: 'none' | 'top' | 'bottom' | 'left' | 'right' | 'fill' - like .NET Dock, within the screen or the parent
 *   Container (the parent places it, see DockLayout). Top / Bottom: full width; Left / Right: full height of the
 *   middle row, width from the Width style (default 30%); Fill: the remaining space.
 * - justifyContent / alignItems: where the children sit (e.g. a logo centred in a Fill container).
 */
export default function Container({
  testID,
  direction = 'vertical',
  background,
  border = false,
  dock = 'none',
  justifyContent = 'auto',
  alignItems = 'auto',
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  children,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container } = splitStyle(style);
  const docked = hasDock(children);
  return (
    <View
      testID={testID}
      style={[
        styles.container,
        direction === 'horizontal' && !docked && styles.horizontal,
        border ? styles.border : null,
        background ? { backgroundColor: background } : null,
        DOCK_STYLE[dock] || null,
        (dock === 'left' || dock === 'right') && container.width === undefined ? styles.sideWidth : null,
        JUSTIFY[justifyContent] ? { justifyContent: JUSTIFY[justifyContent] } : null,
        ALIGN[alignItems] ? { alignItems: ALIGN[alignItems] } : null,
        container,
      ]}
    >
      {docked ? <DockLayout>{children}</DockLayout> : children}
    </View>
  );
}

const DOCK_STYLE = {
  top: { alignSelf: 'stretch', marginVertical: 0 },
  bottom: { alignSelf: 'stretch', marginVertical: 0 },
  left: { alignSelf: 'stretch', marginVertical: 0 },
  right: { alignSelf: 'stretch', marginVertical: 0 },
  fill: { flexGrow: 1, alignSelf: 'stretch' },
};

const styles = StyleSheet.create({
  container: { marginVertical: theme.spacing.xs, gap: theme.spacing.xs },
  horizontal: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.sm },
  border: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius, padding: theme.spacing.md, backgroundColor: theme.colors.surface },
  sideWidth: { width: '30%' },
});
