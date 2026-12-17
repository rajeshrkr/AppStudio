import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';
import { Glyph } from './Icon';
import { componentLayout } from './responsiveDesign';

// App Theme: "filled" or "outline" buttons; the text colour on the primary colour is chosen for contrast.
const outline = theme.button && theme.button.style === 'outline';
const VARIANTS = {
  primary: outline
    ? { background: 'transparent', border: theme.colors.primary, text: theme.colors.primary }
    : { background: theme.colors.primary, border: theme.colors.primary, text: theme.colors.onPrimary || '#ffffff' },
  secondary: { background: theme.colors.surface, border: theme.colors.primary, text: theme.colors.primary },
  danger: outline
    ? { background: 'transparent', border: theme.colors.danger, text: theme.colors.danger }
    : { background: theme.colors.danger, border: theme.colors.danger, text: '#ffffff' },
};

/**
 * Button (FR-CMP-022). While an async onPress is running the button is disabled,
 * preventing duplicate or conflicting actions. A ref guards the gap before the disabled state renders,
 * so two taps in the same instant still start the action once. Design style overrides variant colours.
 */
export default function Button({
  testID,
  text,
  variant = 'primary',
  icon,
  iconPosition = 'left',
  fullWidth = false,
  enabled = true,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  onPress,
}) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const disabled = !enabled || busy || !onPress;
  const { container, text: textStyle } = splitStyle(style);
  const palette = VARIANTS[variant] || VARIANTS.primary;

  const handlePress = async () => {
    if (disabled || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await onPress();
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      aria-disabled={disabled}
      aria-busy={busy}
      accessibilityLabel={text || 'Action'}
      onPress={handlePress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.background, borderColor: palette.border },
        fullWidth && styles.fullWidth,
        container,
        pressed && styles.pressed,
        disabled && onPress && styles.disabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={textStyle.color || palette.text} />
      ) : (
        <View style={styles.content}>
          {icon && iconPosition !== 'right' ? <Glyph name={icon} size={16} color={textStyle.color || palette.text} /> : null}
          <Text style={[styles.text, { color: palette.text }, textStyle]}>{text}</Text>
          {icon && iconPosition === 'right' ? <Glyph name={icon} size={16} color={textStyle.color || palette.text} /> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    ...componentLayout.action,
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.button ? theme.button.radius : theme.radius,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginVertical: theme.spacing.sm,
  },
  fullWidth: { alignSelf: 'stretch' },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 0 },
  text: { fontSize: fs(15), fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.55 },
});
