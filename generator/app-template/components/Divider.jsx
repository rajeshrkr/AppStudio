import { View } from 'react-native';
import { theme } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';

const SPACE = { xs: 4, sm: 8, md: 16, lg: 24, xl: 40 };

/** Divider / Spacer (CR-002): a horizontal line with space around it, or empty space. Line colour = border colour style. */
export default function Divider({ testID, kind = 'line', size = 'md', thickness = 1, visible = true, responsive = 'all', layoutWidth, style }) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container } = splitStyle(style);
  const space = SPACE[size] || SPACE.md;
  if (kind === 'space') return <View testID={testID} aria-hidden style={[{ height: space }, container]} />;
  return (
    <View
      testID={testID}
      accessibilityRole="none"
      style={[{ height: thickness, backgroundColor: container.borderColor || theme.colors.border, marginVertical: space / 2 }, container, { borderWidth: 0 }]}
    />
  );
}
