import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';

/** Collapsible Section / Accordion: a titled card whose content opens and closes when the header is tapped. */
export default function Accordion({
  testID,
  title = 'Section',
  subtitle,
  defaultOpen = true,
  icon,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  children,
  onToggle,
}) {
  const [open, setOpen] = useState(defaultOpen !== false);
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container } = splitStyle(style);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (onToggle) onToggle({ open: next });
  };
  return (
    <View testID={testID} style={[styles.wrapper, container]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
        onPress={toggle}
        style={[styles.header, open && styles.headerOpen]}
      >
        {icon ? <Glyph name={icon} size={18} /> : null}
        <View style={styles.titles}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        <Text style={[styles.chevron, open && styles.chevronOpen]}>›</Text>
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: 12,
    paddingHorizontal: theme.spacing.md,
    minHeight: 48,
  },
  headerOpen: {
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.altRow,
  },
  titles: { flex: 1, minWidth: 0 },
  title: { fontSize: fs(15), fontWeight: '600', color: theme.colors.heading },
  subtitle: { fontSize: fs(12), color: theme.colors.muted, marginTop: 2 },
  chevron: {
    fontSize: fs(22),
    color: theme.colors.muted,
    transform: [{ rotate: '0deg' }],
  },
  chevronOpen: { transform: [{ rotate: '90deg' }] },
  body: { padding: theme.spacing.md, gap: theme.spacing.xs },
});
