import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import FieldFrame from './FieldFrame';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';

/** "12.971599,77.594566" -> { latitude, longitude } (null when not a coordinate pair). */
export function parseLocation(value) {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(value ?? ''));
  return m ? { latitude: Number(m[1]), longitude: Number(m[2]) } : null;
}

/**
 * Location Capture (shared view): one button that reads the device position. The value in the screen store is
 * "latitude,longitude" text (6 decimals); onChange also receives { latitude, longitude, accuracy }.
 * `getPosition(accuracy)` is supplied per platform (expo-location in the app, the browser's geolocation on web).
 */
export default function LocationCaptureView({
  testID,
  label,
  value,
  buttonText = 'Capture location',
  accuracy = 'balanced',
  showCoordinates = true,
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
  onError,
  getPosition,
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [meters, setMeters] = useState(null);
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const disabled = !enabled || readOnly || busy;
  const point = parseLocation(value);

  const capture = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const p = await getPosition(accuracy);
      const latitude = Number(p.latitude.toFixed(6));
      const longitude = Number(p.longitude.toFixed(6));
      setMeters(p.accuracy == null ? null : Math.round(p.accuracy));
      if (onChange)
        onChange(`${latitude},${longitude}`, {
          latitude,
          longitude,
          accuracy: p.accuracy ?? null,
        });
    } catch (e) {
      const message = (e && e.message) || 'Could not read the location.';
      setProblem(message);
      if (onError) onError({ message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error || problem} textStyle={text}>
      <View testID={testID} style={[styles.row, container]}>
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={capture}
          style={[styles.button, error && styles.invalid, disabled && styles.disabled]}
        >
          {busy ? <ActivityIndicator size="small" color={theme.colors.primary} /> : <Glyph name="geo-alt-fill" size={16} />}
          <Text style={styles.buttonText}>{point ? 'Update location' : buttonText}</Text>
        </Pressable>
        {showCoordinates && point ? (
          <View style={styles.coords}>
            <Text style={styles.coordText} selectable>
              {point.latitude.toFixed(6)}, {point.longitude.toFixed(6)}
            </Text>
            {meters != null ? <Text style={styles.meta}>± {meters} m</Text> : null}
          </View>
        ) : null}
      </View>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  invalid: { borderColor: theme.colors.danger },
  disabled: { opacity: 0.6 },
  buttonText: { color: theme.colors.primary, fontWeight: '600', fontSize: fs(14) },
  coords: { minWidth: 0 },
  coordText: {
    color: theme.colors.text,
    fontSize: fs(14),
    fontVariant: ['tabular-nums'],
  },
  meta: { color: theme.colors.muted, fontSize: fs(12) },
});
