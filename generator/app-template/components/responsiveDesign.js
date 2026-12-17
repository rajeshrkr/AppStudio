/** Shared responsive component design tokens. All dimensions are React Native dp. */
import { useWindowDimensions } from 'react-native';
import { theme } from '../theme/theme';
export const ui = {
  minTouch: 48,
  radius: { sm: 8, md: 12, lg: 16 },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
  type: { caption: 12, body: 15, title: 18 },
  colors: { ...theme.colors, success: '#16794b', warning: '#b86b06' },
};
export function useResponsiveComponent() {
  const { width, fontScale } = useWindowDimensions();
  return { width, fontScale, compact: width < 360, tablet: width >= 768,
    gutter: width < 360 ? 12 : width >= 768 ? 24 : 16,
    contentWidth: Math.max(0, width - (width < 360 ? 24 : width >= 768 ? 48 : 32)),
  };
}

/** Common responsive primitives for all generated native components. */
export const componentLayout = {
  field: { minHeight: ui.minTouch, minWidth: 0, maxWidth: '100%' },
  action: { minHeight: ui.minTouch, minWidth: ui.minTouch, maxWidth: '100%' },
  touchRow: { minHeight: ui.minTouch, alignItems: 'center' },
  text: { fontSize: ui.type.body, flexShrink: 1 },
};
export function responsiveColumns(width, preferred = 2) {
  if (!Number.isFinite(width) || width < 480) return 1;
  return width < 768 ? Math.min(2, preferred) : preferred;
}
