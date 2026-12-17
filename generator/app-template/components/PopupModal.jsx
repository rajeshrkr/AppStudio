import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { Glyph } from './Icon';
import Overlay from './Overlay';

const WIDTHS = { small: 340, medium: 520, full: '100%' };

/**
 * Modal / Popup (CR-002): a dialog holding any components. Opened and closed by the OpenModal / CloseModal
 * workflow actions (the screen store holds `open`). `inline` renders the panel in place (Studio canvas).
 */
export default function PopupModal({
  testID,
  open = false,
  title,
  size = 'medium',
  showClose = true,
  dismissOnBackdrop = true,
  inline = false,
  style,
  onClose,
  children,
}) {
  const { container } = splitStyle(style);
  const panel = (
    <View
      testID={testID}
      accessibilityViewIsModal
      style={[styles.panel, size === 'full' ? styles.full : { width: WIDTHS[size] || WIDTHS.medium }, inline && styles.inline, container]}
    >
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
          {title}
        </Text>
        {showClose ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => onClose && onClose()}>
            <Glyph name="x-lg" size={16} color={theme.colors.muted} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        {children}
      </ScrollView>
    </View>
  );
  if (inline) return panel;
  return (
    <Overlay visible={open} onRequestClose={() => onClose && onClose()}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close" onPress={() => dismissOnBackdrop && onClose && onClose()} />
        {panel}
      </View>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 37, 71, 0.45)', alignItems: 'center', justifyContent: 'center', padding: theme.spacing.lg },
  panel: { maxWidth: '100%', maxHeight: '90%', backgroundColor: theme.colors.surface, borderRadius: theme.radius + 4, overflow: 'hidden' },
  full: { width: '100%', height: '100%', maxHeight: '100%' },
  inline: { width: '100%', maxHeight: undefined, borderWidth: 1, borderColor: theme.colors.border },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  title: { flex: 1, fontSize: fs(16), fontWeight: '700', color: theme.colors.heading },
  body: { flexGrow: 0 },
  bodyContent: { padding: theme.spacing.md },
});
