import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';
import { fs } from '../theme/theme';

/** Single-line measured marquee. Uses the native Animated driver and cancels on unmount. */
export default function MarqueeText({ text = '', direction = 'left', speed = 45, pauseMs = 600, enabled = true, numberOfLines = 1, visible = true, responsive = 'all', layoutWidth, style, testID }) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const progress = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const { container, text: textStyle } = splitStyle(style);
  useEffect(() => {
    progress.stopAnimation();
    progress.setValue(0);
    if (!enabled || !show || !width || !contentWidth) return undefined;
    const distance = width + contentWidth;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: Math.max(1000, distance / Math.max(5, Math.min(300, Number(speed) || 45)) * 1000), easing: Easing.linear, useNativeDriver: true }),
      Animated.delay(Math.max(0, Math.min(10000, Number(pauseMs) || 0))),
      Animated.timing(progress, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [progress, width, contentWidth, enabled, show, direction, speed, pauseMs, text]);
  if (!show) return null;
  if (!enabled) return <Text testID={testID} numberOfLines={numberOfLines} style={[{ fontSize: fs(15), color: '#253b55' }, container, textStyle]}>{String(text ?? '')}</Text>;
  const from = direction === 'right' ? -contentWidth : width;
  const to = direction === 'right' ? width : -contentWidth;
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return <View testID={testID} accessibilityLabel={String(text ?? '')} onLayout={event => setWidth(event.nativeEvent.layout.width)} style={[{ width: '100%', overflow: 'hidden', minHeight: 24, justifyContent: 'center' }, container]}>
    <Animated.View style={{ transform: [{ translateX }], alignSelf: 'flex-start' }}>
      <Text numberOfLines={1} onLayout={event => setContentWidth(event.nativeEvent.layout.width)} style={[{ fontSize: fs(15), color: '#253b55' }, textStyle]}>{String(text ?? '')}</Text>
    </Animated.View>
  </View>;
}
