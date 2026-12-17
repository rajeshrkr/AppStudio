import { useWindowDimensions } from 'react-native';

export const TABLET_BREAKPOINT = 600;

/**
 * Shared visibility rule for every component: `visible` flag plus the responsive "Show on" setting
 * (all | phone | tablet). `layoutWidth` lets a host (e.g. the Studio canvas) supply its own width.
 */
export function useVisibility(visible = true, responsive = 'all', layoutWidth) {
  const { width } = useWindowDimensions();
  const effectiveWidth = layoutWidth || width;
  if (visible === false) return false;
  if (responsive === 'phone') return effectiveWidth < TABLET_BREAKPOINT;
  if (responsive === 'tablet') return effectiveWidth >= TABLET_BREAKPOINT;
  return true;
}

/** Current layout width (window width unless a host supplies one). */
export function useLayoutWidth(layoutWidth) {
  const { width } = useWindowDimensions();
  return layoutWidth || width;
}
