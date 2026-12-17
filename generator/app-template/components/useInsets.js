import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Space taken by the status bar / notch (top) and the phone's navigation bar (bottom). Android apps draw edge to edge,
 * so anything at the bottom of the screen (toasts, fixed bars) must stay above `bottom`.
 * The Studio preview has no phone bars: useInsets.web.js gives zeros there.
 */
export default function useInsets() {
  return useSafeAreaInsets();
}
