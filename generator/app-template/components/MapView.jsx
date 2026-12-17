import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import RNMapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { initialRegion, readMarkers } from '../services/mapGeo';
import { useVisibility } from './useVisibility';

/**
 * Map (Google Maps on Android, react-native-maps). Markers come from a stored procedure (Data tab: one row per place)
 * or the design-time sample. The Google Maps key is not in the source: the Studio adds it at build time from the
 * project's build variable GOOGLE_MAPS_API_KEY.
 *   onMarkerPress  event: { row, index, latitude, longitude, title }   (the marker's row from the procedure)
 *   onMapPress     event: { latitude, longitude }                       (e.g. pick a location)
 */
export default function MapView({
  testID,
  label,
  markers,
  latitudeField = 'Latitude',
  longitudeField = 'Longitude',
  titleField = 'Title',
  subtitleField = 'Subtitle',
  colorField = 'Color',
  latitude,
  longitude,
  zoom = 12,
  fitToMarkers = true,
  showUserLocation = false,
  mapType = 'standard',
  height = 280,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  onMarkerPress,
  onMapPress,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const ref = useRef(null);
  const points = useMemo(
    () => readMarkers(markers, { lat: latitudeField, lng: longitudeField, title: titleField, subtitle: subtitleField, colour: colorField }),
    [markers, latitudeField, longitudeField, titleField, subtitleField, colorField],
  );
  const region = useMemo(() => initialRegion({ markers: points, fit: fitToMarkers, latitude, longitude, zoom }), [points, fitToMarkers, latitude, longitude, zoom]);
  const [locationAllowed, setLocationAllowed] = useState(false);

  // "Show my location" needs the location permission; asked once when the map is shown.
  useEffect(() => {
    if (!showUserLocation || !show) return;
    Location.requestForegroundPermissionsAsync()
      .then((r) => setLocationAllowed(r.status === 'granted'))
      .catch(() => setLocationAllowed(false));
  }, [showUserLocation, show]);

  // New markers from the procedure: move the map to show them all.
  useEffect(() => {
    if (ref.current && fitToMarkers && points.length) ref.current.animateToRegion(region, 400);
  }, [region, fitToMarkers, points.length]);

  if (!show) return null;
  const { container } = splitStyle(style);
  return (
    <View testID={testID} style={[styles.wrap, container]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.frame, { height: Number(height) > 80 ? Number(height) : 280 }]}>
        <RNMapView
          ref={ref}
          style={StyleSheet.absoluteFill}
          provider={PROVIDER_GOOGLE}
          initialRegion={region}
          mapType={['satellite', 'hybrid'].includes(mapType) ? mapType : 'standard'}
          showsUserLocation={showUserLocation && locationAllowed}
          showsMyLocationButton={showUserLocation && locationAllowed}
          onPress={(e) => {
            // A tap on a marker also reaches the map on Android: only plain map taps count here.
            if (!onMapPress || e.nativeEvent.action === 'marker-press') return;
            const { latitude: lat, longitude: lng } = e.nativeEvent.coordinate;
            onMapPress({ latitude: lat, longitude: lng });
          }}
        >
          {points.map((m) => (
            <Marker
              key={`${m.index}-${m.latitude}-${m.longitude}`}
              coordinate={{ latitude: m.latitude, longitude: m.longitude }}
              title={m.title || undefined}
              description={m.subtitle || undefined}
              pinColor={m.colour}
              onPress={() => onMarkerPress && onMarkerPress({ row: m.row, index: m.index, latitude: m.latitude, longitude: m.longitude, title: m.title })}
            />
          ))}
        </RNMapView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  label: { fontSize: fs(14), fontWeight: '600', color: theme.colors.text, marginBottom: 6 },
  frame: { borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border, backgroundColor: '#e8eef5' },
});
