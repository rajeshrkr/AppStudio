import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';
import { fs } from '../theme/theme';

/** Timer is cleaned up on unmount; static text is shown when disabled. */
export default function BlinkText({ text = '', intervalMs = 700, enabled = true, startVisible = true, visibleOpacity = 1, hiddenOpacity = 0, numberOfLines = 2, visible = true, responsive = 'all', layoutWidth, style, testID }) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const [phase, setPhase] = useState(startVisible);
  useEffect(() => {
    setPhase(startVisible);
    if (!enabled || !show) return undefined;
    const timer = setInterval(() => setPhase(previous => !previous), Math.max(250, Math.min(10000, Number(intervalMs) || 700)));
    return () => clearInterval(timer);
  }, [enabled, show, intervalMs, startVisible]);
  if (!show) return null;
  const { container, text: textStyle } = splitStyle(style);
  const opacity = enabled ? (phase ? visibleOpacity : hiddenOpacity) : 1;
  return <Text testID={testID} accessibilityLabel={String(text ?? '')} numberOfLines={numberOfLines || undefined} style={[{ fontSize: fs(15), color: '#253b55', opacity: Math.max(0, Math.min(1, Number(opacity))) }, container, textStyle]}>{String(text ?? '')}</Text>;
}
