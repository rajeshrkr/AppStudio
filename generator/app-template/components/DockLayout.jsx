import React from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Dock layout (Increment 78), like .NET Dock: each docked Container is wrapped in a <DockSlot dock="..."> by the
 * generator (and by the Studio Preview). DockLayout arranges the children:
 *
 *   [ Top ... ]
 *   [ Left ... | Fill + undocked children (in order) | ... Right ]
 *   [ ... Bottom ]
 *
 * Top / Bottom take the full width, Left / Right the full height of the middle row, Fill the remaining space.
 * The docked Container sizes itself (Container.jsx): Left / Right use their Width style (default 30%).
 */
export function DockSlot({ children }) {
  return children;
}

const DOCKS = ['top', 'bottom', 'left', 'right', 'fill'];
export const dockOf = (child) => (React.isValidElement(child) && child.type === DockSlot && DOCKS.includes(child.props.dock) ? child.props.dock : 'none');

/** Does this list of children contain a docked child? */
export const hasDock = (children) => React.Children.toArray(children).some((c) => dockOf(c) !== 'none');

export default function DockLayout({ children, style }) {
  const list = React.Children.toArray(children);
  const by = (d) => list.filter((c) => dockOf(c) === d);
  const lefts = by('left');
  const rights = by('right');
  const middle = list.filter((c) => ['none', 'fill'].includes(dockOf(c)));
  const sides = lefts.length > 0 || rights.length > 0;
  // In the middle row the centre shares the width (flexBasis 0); alone it simply grows downwards.
  const center = <View style={[styles.center, sides && styles.centerInRow]}>{middle}</View>;
  return (
    <View style={[styles.root, style]}>
      {by('top')}
      {sides ? (
        <View style={styles.row}>
          {lefts}
          {center}
          {rights}
        </View>
      ) : (
        center
      )}
      {by('bottom')}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, flexDirection: 'column' },
  row: { flexGrow: 1, flexDirection: 'row', alignItems: 'stretch' },
  center: { flexGrow: 1, flexDirection: 'column' },
  centerInRow: { flexShrink: 1, flexBasis: 0, minWidth: 0 },
});
