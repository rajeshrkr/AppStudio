import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '../theme/theme';

/**
 * "Loading data..." layer of a screen while its data calls run (Screen settings > Loader).
 * store: the screen's store hook; blocking: touches are blocked while loading; showCancel: a Cancel button.
 */
export default function LoadingOverlay({ store, message = 'Loading data...', size = 'large', blocking = true, showCancel = false }) {
  const pending = store((s) => s.pendingRequests);
  if (!pending) return null;
  return (
    <View pointerEvents={blocking ? 'auto' : 'none'} style={styles.overlay} accessibilityLabel="Loading data" accessibilityLiveRegion="polite">
      <View style={styles.panel}>
        <ActivityIndicator size={size} color={theme.colors.primary} />
        <Text style={styles.text}>{message}</Text>
        {showCancel ? (
          <Pressable accessibilityRole="button" onPress={() => store.getState().cancelRequests()} style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 999, elevation: 20, backgroundColor: 'rgba(0,0,0,0.32)', alignItems: 'center', justifyContent: 'center' },
  panel: { backgroundColor: theme.colors.background, borderRadius: 12, minWidth: 160, padding: 24, alignItems: 'center', gap: 12 },
  text: { color: theme.colors.text, fontSize: 12 },
  cancel: { paddingVertical: 8, paddingHorizontal: 20, borderRadius: 6, borderWidth: 1, borderColor: theme.colors.primary },
  cancelText: { color: theme.colors.primary, fontSize: 13 },
});
