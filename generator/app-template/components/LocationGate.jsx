import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePathname } from 'expo-router';
import { locationService } from '../services/locationBridge';
import { LOCATION_POLICY, LOCATION_ROUTES } from '../services/locationConfig';
import { routeNeedsLocation } from '../services/locationLogic';
import { theme, fs } from '../theme/theme';

const RECHECK_MS = 30000;

/**
 * Location & Tracking: covers a screen that needs location (all screens, or the selected ones) until location is
 * on - and, with a geofence, until the user is inside an approved site. Rechecked every 30 s and when the app
 * returns to the foreground.
 */
export default function LocationGate({ children }) {
  const pathname = usePathname();
  const route = String(pathname || '').replace(/^\/+/, '').split('/')[0] || 'index';
  const needed = routeNeedsLocation(LOCATION_POLICY, route, LOCATION_ROUTES);
  const [status, setStatus] = useState(null); // null = not checked yet
  const [busy, setBusy] = useState(false);
  const active = useRef(true);

  const check = useCallback(
    async (ask = false) => {
      const service = locationService();
      if (!needed || !service) return;
      setBusy(true);
      try {
        const r = await service.checkLocation({ requireInside: LOCATION_POLICY.geofence.enabled, ask });
        if (active.current) setStatus(r);
      } finally {
        if (active.current) setBusy(false);
      }
    },
    [needed],
  );

  useEffect(() => {
    active.current = true;
    setStatus(null);
    if (!needed) return undefined;
    check(true);
    const timer = setInterval(() => check(false), RECHECK_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check(false));
    return () => {
      active.current = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [needed, route, check]);

  const blocked = needed && status && !status.ok;
  const allow = async () => {
    if (status && status.canAskAgain === false) await Linking.openSettings();
    else await check(true);
  };

  return (
    <View style={styles.root}>
      {children}
      {blocked ? (
        <View style={styles.cover} accessibilityViewIsModal>
          <View style={styles.card}>
            <Text style={styles.pin} accessibilityElementsHidden>
              {'⌖'}
            </Text>
            <Text style={styles.title}>Location needed</Text>
            <Text style={styles.message}>{status.reason}</Text>
            <Pressable accessibilityRole="button" style={styles.primary} onPress={allow} disabled={busy}>
              <Text style={styles.primaryText}>{status.canAskAgain === false ? 'Open settings' : 'Allow location'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => check(false)} disabled={busy}>
              {busy ? <ActivityIndicator color={theme.colors.primary} /> : <Text style={styles.secondaryText}>Try again</Text>}
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  cover: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,37,71,0.55)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: theme.colors.surface, borderRadius: 14, padding: 22, alignItems: 'center' },
  pin: { fontSize: fs(40), color: theme.colors.primary, marginBottom: 6 },
  title: { fontSize: fs(18), fontWeight: '700', color: theme.colors.heading, marginBottom: 6 },
  message: { fontSize: fs(14), color: theme.colors.text, textAlign: 'center', marginBottom: 18 },
  primary: { alignSelf: 'stretch', backgroundColor: theme.colors.primary, borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  primaryText: { color: '#ffffff', fontWeight: '600', fontSize: fs(15) },
  secondary: { alignSelf: 'stretch', paddingVertical: 12, alignItems: 'center', marginTop: 6 },
  secondaryText: { color: theme.colors.primary, fontWeight: '600', fontSize: fs(15) },
});
