import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { fromView, initialRegion, readMarkers, tilesFor, toView, zoomForRegion } from '../services/mapGeo';
import { useVisibility } from './useVisibility';

/**
 * Map in the Studio (screen designer canvas and Preview): OpenStreetMap tiles drawn in the browser, no library and no
 * key. Same markers, fields and events as the app's Google map (MapView.jsx). Not copied into generated apps.
 */
const TILE_URL = (t) => `https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`;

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
  height = 280,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  onMarkerPress,
  onMapPress,
  staticView = false, // screen designer canvas: a picture of the map, so the component can be selected and dragged
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const points = useMemo(
    () => readMarkers(markers, { lat: latitudeField, lng: longitudeField, title: titleField, subtitle: subtitleField, colour: colorField }),
    [markers, latitudeField, longitudeField, titleField, subtitleField, colorField],
  );
  const mapHeight = Number(height) > 80 ? Number(height) : 280;
  const [width, setWidth] = useState(Number(layoutWidth) > 0 ? Number(layoutWidth) - 24 : 320);
  const [measured, setMeasured] = useState(false); // the real width is known (first layout)
  const widthRef = useRef(width);
  widthRef.current = width;
  const [view, setView] = useState(null); // { latitude, longitude, zoom }
  const [selected, setSelected] = useState(null);

  // Open around the markers (or the set centre): again when the procedure's rows or the settings change, and once
  // when the map's real width is known. Not on every width change, so the user's own pan / zoom stays.
  useEffect(() => {
    const region = initialRegion({ markers: points, fit: fitToMarkers, latitude, longitude, zoom });
    const z = fitToMarkers && points.length ? zoomForRegion(region, widthRef.current, mapHeight) : Math.round(Number(zoom) || 12);
    setView({ latitude: region.latitude, longitude: region.longitude, zoom: Math.min(18, Math.max(2, z)) });
    setSelected(null);
  }, [points, fitToMarkers, latitude, longitude, zoom, mapHeight, measured]);

  // Drag to move; a short tap is a map press.
  const drag = useRef({ x: 0, y: 0, moved: false, start: null });
  const viewRef = useRef(view);
  viewRef.current = view && { ...view, width, height: mapHeight };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          drag.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY, moved: false, start: viewRef.current };
        },
        onPanResponderMove: (e, g) => {
          if (Math.abs(g.dx) + Math.abs(g.dy) > 4) drag.current.moved = true;
          const s = drag.current.start;
          if (!s) return;
          const centre = fromView(s.width / 2 - g.dx, s.height / 2 - g.dy, s);
          setView({ latitude: centre.latitude, longitude: centre.longitude, zoom: s.zoom });
        },
        onPanResponderRelease: () => {
          const d = drag.current;
          if (!d.moved && d.start && onMapPress) onMapPress(fromView(d.x, d.y, d.start));
          if (!d.moved) setSelected(null);
        },
      }),
    [onMapPress],
  );

  if (!show) return null;
  const { container } = splitStyle(style);
  const v = view && { ...view, width, height: mapHeight };
  const tiles = v ? tilesFor(v) : [];
  const zoomBy = (d) => setView((old) => old && { ...old, zoom: Math.min(18, Math.max(2, old.zoom + d)) });

  return (
    <View testID={testID} style={[styles.wrap, container]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.frame, { height: mapHeight }]} onLayout={(e) => {
          setWidth(Math.round(e.nativeEvent.layout.width) || width);
          setMeasured(true);
        }}>
        <View style={StyleSheet.absoluteFill} {...(staticView ? {} : pan.panHandlers)} pointerEvents={staticView ? 'none' : 'auto'}>
          {tiles.map((t) => (
            <Image key={t.key} source={{ uri: TILE_URL(t) }} style={[styles.tile, { left: t.left, top: t.top }]} draggable={false} />
          ))}
        </View>
        {v &&
          points.map((m) => {
            const p = toView(m, v);
            if (p.left < -20 || p.top < -40 || p.left > width + 20 || p.top > mapHeight + 40) return null;
            const isSelected = selected === m.index;
            return (
              <View key={`${m.index}`} style={[styles.markerBox, { left: p.left - 14, top: p.top - 34 }]} pointerEvents={staticView ? 'none' : 'box-none'}>
                {isSelected && (m.title || m.subtitle) ? (
                  // Above the pin, or below it when the pin is near the top edge.
                  <View style={[styles.callout, p.top < 80 ? styles.calloutBelow : styles.calloutAbove]} pointerEvents="none">
                    {m.title ? <Text style={styles.calloutTitle} numberOfLines={1}>{m.title}</Text> : null}
                    {m.subtitle ? <Text style={styles.calloutText} numberOfLines={2}>{m.subtitle}</Text> : null}
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={m.title || 'Map marker'}
                  onPress={() => {
                    setSelected(m.index);
                    if (onMarkerPress) onMarkerPress({ row: m.row, index: m.index, latitude: m.latitude, longitude: m.longitude, title: m.title });
                  }}
                  style={styles.pinHit}
                >
                  <View style={[styles.pin, { backgroundColor: m.colour }]}>
                    <View style={styles.pinDot} />
                  </View>
                  <View style={[styles.pinTail, { borderTopColor: m.colour }]} />
                </Pressable>
              </View>
            );
          })}
        <View style={styles.zoomBox} pointerEvents={staticView ? 'none' : 'auto'}>
          <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" onPress={() => zoomBy(1)} style={styles.zoomBtn}>
            <Text style={styles.zoomText}>+</Text>
          </Pressable>
          <View style={styles.zoomLine} />
          <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" onPress={() => zoomBy(-1)} style={styles.zoomBtn}>
            <Text style={styles.zoomText}>−</Text>
          </Pressable>
        </View>
        <Text style={styles.attribution}>© OpenStreetMap · Google Maps in the app</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  label: { fontSize: fs(14), fontWeight: '600', color: theme.colors.text, marginBottom: 6 },
  frame: { borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border, backgroundColor: '#e8eef5', position: 'relative' },
  tile: { position: 'absolute', width: 256, height: 256 },
  markerBox: { position: 'absolute', width: 28, height: 34, alignItems: 'center' },
  pinHit: { alignItems: 'center', cursor: 'pointer' },
  pin: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  pinDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  pinTail: { width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 9, borderLeftColor: 'transparent', borderRightColor: 'transparent', marginTop: -2 },
  callout: { position: 'absolute', left: -66, width: 160, zIndex: 2, backgroundColor: '#fff', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 9, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  calloutAbove: { bottom: 38 },
  calloutBelow: { top: 38 },
  calloutTitle: { fontSize: fs(13), fontWeight: '600', color: theme.colors.text },
  calloutText: { fontSize: fs(12), color: theme.colors.muted, marginTop: 1 },
  zoomBox: { position: 'absolute', right: 8, top: 8, backgroundColor: '#fff', borderRadius: 6, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  zoomBtn: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
  zoomText: { fontSize: 18, color: '#333', lineHeight: 20 },
  zoomLine: { height: 1, backgroundColor: '#e3e3e3' },
  attribution: { position: 'absolute', right: 0, bottom: 0, fontSize: 10, color: '#444', backgroundColor: 'rgba(255,255,255,0.75)', paddingHorizontal: 4, paddingVertical: 1 },
});
