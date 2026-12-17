import { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { closeDialog, dismissToast, getMessages, subscribeMessages } from '../services/messages';
import useInsets from './useInsets';

/**
 * Shows toasts and message / confirm dialogs raised by action steps. Placed once over the whole app
 * (app/_layout.jsx) and over the phone frame in the Studio preview.
 */
export default function MessageHost() {
  const { toasts, dialog } = useSyncExternalStore(subscribeMessages, getMessages, getMessages);
  // Toasts stay above the phone's navigation bar (the app draws behind it) and above a bottom menu (about 72 dp),
  // where Android shows its own toasts.
  const insets = useInsets();
  if (!dialog && toasts.length === 0) return null;
  return (
    <View style={styles.layer} pointerEvents="box-none">
      {dialog ? (
        <View style={[styles.backdrop, { paddingTop: theme.spacing.lg + insets.top, paddingBottom: theme.spacing.lg + insets.bottom }]} testID="app-dialog">
          <View style={styles.dialog} accessibilityRole="alert">
            <Text style={styles.title}>{dialog.title}</Text>
            {dialog.message ? <Text style={styles.message}>{dialog.message}</Text> : null}
            <View style={styles.buttons}>
              {dialog.kind === 'confirm' ? (
                <Pressable accessibilityRole="button" testID="app-dialog-cancel" onPress={() => closeDialog(false)} style={[styles.button, styles.cancel]}>
                  <Text style={styles.cancelText}>{dialog.cancelText}</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" testID="app-dialog-ok" onPress={() => closeDialog(true)} style={[styles.button, styles.ok]}>
                <Text style={styles.okText}>{dialog.okText}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
      <View style={[styles.toasts, { bottom: TOAST_OFFSET + insets.bottom }]} pointerEvents="box-none">
        {toasts.map((t) => (
          <Pressable key={t.id} testID="app-toast" accessibilityRole="alert" onPress={() => dismissToast(t.id)} style={styles.toast}>
            {t.title ? <Text style={styles.toastTitle}>{t.title}</Text> : null}
            <Text style={styles.toastText}>{t.message}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const TOAST_OFFSET = 88;

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000 },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 37, 71, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  dialog: { width: '100%', maxWidth: 360, backgroundColor: theme.colors.surface, borderRadius: 12, padding: theme.spacing.lg },
  title: { fontSize: fs(17), fontWeight: '700', color: theme.colors.heading, marginBottom: theme.spacing.sm },
  message: { fontSize: fs(15), color: theme.colors.text, lineHeight: 21 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: theme.spacing.lg, gap: theme.spacing.sm },
  button: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: theme.radius, minWidth: 84, alignItems: 'center' },
  ok: { backgroundColor: theme.colors.primary },
  okText: { color: '#ffffff', fontWeight: '600', fontSize: fs(15) },
  cancel: { backgroundColor: theme.colors.altRow, borderWidth: 1, borderColor: theme.colors.border },
  cancelText: { color: theme.colors.text, fontWeight: '600', fontSize: fs(15) },
  toasts: { position: 'absolute', left: theme.spacing.md, right: theme.spacing.md, bottom: theme.spacing.lg, alignItems: 'center' },
  toast: {
    backgroundColor: theme.colors.heading,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginTop: theme.spacing.sm,
    maxWidth: 420,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  toastTitle: { color: '#ffffff', fontWeight: '700', fontSize: fs(14), marginBottom: 2 },
  toastText: { color: '#ffffff', fontSize: fs(14) },
});
