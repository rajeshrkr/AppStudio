import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import FieldFrame from './FieldFrame';
import { useVisibility } from './useVisibility';

const round = (n) => Math.round(n * 10) / 10;
const strokePath = (points) => (points.length ? `M${points.map(([x, y]) => `${round(x)},${round(y)}`).join(' L')}${points.length === 1 ? ' l0.1,0' : ''}` : '');

/** The SVG text saved as the field value (empty when nothing is drawn). */
export function signatureSvg(strokes, width, height, color, penWidth) {
  const paths = strokes.filter((s) => s.length).map((s) => `<path d="${strokePath(s)}"/>`);
  if (!paths.length) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width)}" height="${Math.round(height)}" viewBox="0 0 ${Math.round(width)} ${Math.round(height)}"><g fill="none" stroke="${color}" stroke-width="${penWidth}" stroke-linecap="round" stroke-linejoin="round">${paths.join('')}</g></svg>`;
}

/**
 * Signature Pad: draw with a finger (or mouse in the browser). The value in the screen store is the signature as
 * SVG text (send it to a stored procedure as NVARCHAR(MAX)), or '' when cleared. No extra native library.
 */
export default function SignaturePad({
  testID,
  label,
  value,
  height = 160,
  penColor = '#0f2547',
  penWidth = 2,
  placeholder = 'Sign here',
  clearText = 'Clear',
  required = false,
  readOnly = false,
  helpText,
  error = null,
  visible = true,
  enabled = true,
  responsive = 'all',
  layoutWidth,
  style,
  onChange,
}) {
  const [strokes, setStrokes] = useState([]);
  const size = useRef({ width: 300, height });
  const live = useRef([]);
  const disabled = !enabled || readOnly;
  const finish = () => {
    const svg = signatureSvg(live.current, size.current.width, size.current.height, penColor, penWidth);
    if (onChange) onChange(svg);
  };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const { locationX, locationY } = e.nativeEvent;
          live.current = [...live.current, [[locationX, locationY]]];
          setStrokes(live.current);
        },
        onPanResponderMove: (e) => {
          const { locationX, locationY } = e.nativeEvent;
          const all = live.current.slice();
          const last = all[all.length - 1] || [];
          all[all.length - 1] = [...last, [locationX, locationY]];
          live.current = all;
          setStrokes(all);
        },
        onPanResponderRelease: finish,
        onPanResponderTerminate: finish,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [disabled, penColor, penWidth, onChange],
  );
  // Cleared from outside (Reset form, Clear data, Set property ''): drop the drawing.
  useEffect(() => {
    if (!value && live.current.length) {
      live.current = [];
      setStrokes([]);
    }
  }, [value]);
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const hasInk = strokes.some((s) => s.length);
  const clear = () => {
    live.current = [];
    setStrokes([]);
    if (onChange) onChange('');
  };
  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <View
        testID={testID}
        accessibilityLabel={label || 'Signature'}
        onLayout={(e) => {
          size.current = {
            width: e.nativeEvent.layout.width,
            height: e.nativeEvent.layout.height,
          };
        }}
        style={[styles.pad, { height: Number(height) || 160 }, error && styles.invalid, disabled && styles.disabled, container]}
        {...responder.panHandlers}
      >
        <Svg width="100%" height="100%" pointerEvents="none">
          {(hasInk ? strokes : []).map((s, i) => (
            <Path key={i} d={strokePath(s)} stroke={penColor} strokeWidth={penWidth} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ))}
        </Svg>
        {!hasInk ? (
          <Text style={styles.hint} pointerEvents="none">
            {placeholder}
          </Text>
        ) : null}
        <View style={styles.line} pointerEvents="none" />
      </View>
      {!disabled ? (
        <Pressable accessibilityRole="button" onPress={clear} style={styles.clear}>
          <Text style={styles.clearText}>{clearText}</Text>
        </Pressable>
      ) : null}
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  pad: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius,
    backgroundColor: theme.colors.surface,
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? { cursor: 'crosshair', touchAction: 'none', userSelect: 'none' } : null),
  },
  invalid: { borderColor: theme.colors.danger },
  disabled: { backgroundColor: theme.colors.altRow },
  hint: {
    position: 'absolute',
    left: 14,
    top: 12,
    color: theme.colors.muted,
    fontSize: fs(13),
  },
  line: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 28,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    borderStyle: 'dashed',
  },
  clear: {
    alignSelf: 'flex-end',
    paddingVertical: 6,
    paddingHorizontal: 4,
    minHeight: 32,
  },
  clearText: { color: theme.colors.primary, fontWeight: '600', fontSize: fs(13) },
});
