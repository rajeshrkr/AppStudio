import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';
import { Glyph } from './Icon';

/** Text / Heading (CR-002): static or bound text in one of five variants; style overrides the variant. */
export default function TextBlock({ testID, text, variant = 'body', numberOfLines, icon, iconPosition = 'left', visible = true, responsive = 'all', layoutWidth, style, onPress }) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container, text: textStyle } = splitStyle(style);
  const heading = variant.startsWith('heading');
  const content = (
    <Text
      testID={onPress ? undefined : testID}
      accessibilityRole={heading ? 'header' : 'text'}
      aria-level={heading ? Number(variant.slice(-1)) : undefined}
      numberOfLines={numberOfLines || undefined}
      style={[styles.base, styles[variant] || styles.body, container, textStyle]}
    >
      {text === null || text === undefined ? '' : String(text)}
    </Text>
  );
  const decorated = icon ? (<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    {iconPosition !== 'right' ? <Glyph name={icon} size={16} color={textStyle.color || theme.colors.text} /> : null}
    {content}
    {iconPosition === 'right' ? <Glyph name={icon} size={16} color={textStyle.color || theme.colors.text} /> : null}
  </View>) : content;
  if (!onPress) return decorated;
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress}>
      {decorated}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { marginVertical: theme.spacing.xs },
  heading1: { fontSize: fs(26), fontWeight: '700', color: theme.colors.heading },
  heading2: { fontSize: fs(21), fontWeight: '700', color: theme.colors.heading },
  heading3: { fontSize: fs(17), fontWeight: '600', color: theme.colors.heading },
  body: { fontSize: fs(15), color: theme.colors.text, lineHeight: 21 },
  caption: { fontSize: fs(12), color: theme.colors.muted },
});
