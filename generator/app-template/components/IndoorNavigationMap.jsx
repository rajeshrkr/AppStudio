import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Polyline, Rect } from 'react-native-svg';
import { splitStyle } from '../services/runtime';
import { mapPins, parseRoutePoints } from '../services/indoorRoute';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';
import { theme, fs } from '../theme/theme';

/**
 * Indoor / factory navigation map: the route from the entry gate to the destination over a common site map.
 * Coordinates are 0-100 percentages of the map. `routePoints` and `markers` take [{x,y}], [[x,y]] or the same
 * as JSON text, so a stored procedure column (e.g. RoutePoints "[[10,85],[20,85],[20,35]]") can be bound directly.
 * With an https `mapUrl` the route is drawn over that image; without one, a neutral site plan is drawn.
 * Without markers, the first and last route points are pinned as the entry gate and the destination.
 */
const BLOCKS = [
  [6, 6, 22, 14],
  [34, 6, 26, 12],
  [66, 6, 16, 12],
  [28, 26, 22, 18],
  [56, 24, 24, 16],
  [6, 30, 12, 22],
  [26, 50, 18, 16],
  [52, 50, 26, 18],
  [84, 30, 10, 26],
  [30, 72, 30, 8],
  [66, 74, 26, 10],
];

function Pin({ pin, color, testID }) {
  const destination = pin.type === 'destination';
  const bg = destination ? '#13293d' : color;
  return (
    <View testID={testID} pointerEvents="none" style={[styles.pinWrap, { left: `${pin.x}%`, top: `${pin.y}%` }]}>
      <View style={[styles.pin, { backgroundColor: bg }]}>
        <Glyph name={destination ? 'building' : pin.type === 'origin' ? 'door-open' : 'geo-alt-fill'} size={13} color="#ffffff" />
      </View>
      {pin.label ? (
        <View style={[styles.pinLabel, { borderColor: bg }]}>
          <Text style={[styles.pinLabelText, { color: bg }]} numberOfLines={1}>
            {pin.label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export default function IndoorNavigationMap({
  testID,
  title = 'Factory navigation',
  mapUrl = '',
  originLabel = 'Main Gate',
  destinationLabel = 'Administration Block',
  markers = [],
  routePoints = [],
  height = 280,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const [size, setSize] = useState({ w: 0, h: 0 });
  if (!show) return null;
  const { container } = splitStyle(style);
  const color = theme.colors.primary;
  const points = parseRoutePoints(routePoints);
  const pins = mapPins(markers, points, originLabel, destinationLabel);
  const image = typeof mapUrl === 'string' && /^https:\/\//i.test(mapUrl.trim()) ? mapUrl.trim() : '';
  const mapHeight = Math.min(800, Math.max(160, Number(height) || 280));
  const { w, h } = size;
  const px = (p) => `${((p.x / 100) * w).toFixed(1)},${((p.y / 100) * h).toFixed(1)}`;
  const line = points.map(px).join(' ');
  const from = originLabel || (pins[0] && pins[0].label) || '';
  const to = destinationLabel || (pins[1] && pins[1].label) || '';

  return (
    <View
      testID={testID}
      style={[styles.wrap, container]}
      accessibilityRole="image"
      accessibilityLabel={points.length ? `Route from ${from} to ${to}` : 'Site map, no route selected'}
    >
      {title ? (
        <View style={styles.header}>
          <Glyph name="signpost-split" size={16} color={color} />
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        </View>
      ) : null}
      <View style={[styles.map, { height: mapHeight }]} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {image ? <Image source={{ uri: image }} resizeMode="stretch" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors /> : null}
        {w > 0 && h > 0 ? (
          <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
            {!image ? (
              <>
                <Rect x="0" y="0" width={w} height={h} fill="#f3f6f9" />
                {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((g) => (
                  <Line key={`gx${g}`} x1={(g / 100) * w} y1="0" x2={(g / 100) * w} y2={h} stroke="#e6ecf2" strokeWidth="1" />
                ))}
                {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((g) => (
                  <Line key={`gy${g}`} x1="0" y1={(g / 100) * h} x2={w} y2={(g / 100) * h} stroke="#e6ecf2" strokeWidth="1" />
                ))}
                {BLOCKS.map(([x, y, bw, bh], i) => (
                  <Rect key={`b${i}`} x={(x / 100) * w} y={(y / 100) * h} width={(bw / 100) * w} height={(bh / 100) * h} rx="4" fill="#e1e8ef" stroke="#d3dce6" strokeWidth="1" />
                ))}
                <Rect x="2" y="2" width={w - 4} height={h - 4} rx="8" fill="none" stroke="#c4cfdb" strokeWidth="2" strokeDasharray="6 4" />
              </>
            ) : null}
            {points.length > 1 ? (
              <>
                <Polyline points={line} fill="none" stroke="#ffffff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
                <Polyline points={line} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
                <Polyline points={line} fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 7" strokeLinecap="round" strokeLinejoin="round" />
              </>
            ) : null}
          </Svg>
        ) : null}
        {w > 0 ? pins.map((pin, i) => <Pin key={`p${i}`} pin={pin} color={color} testID={testID ? `${testID}-pin${i}` : undefined} />) : null}
        {!points.length ? (
          <View style={styles.emptyWrap} pointerEvents="none">
            <Text style={styles.empty}>Choose the entry gate and the destination to see the route.</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.legend}>
        <Text style={styles.legendText} numberOfLines={1}>
          <Text style={{ color }}>{'● '}</Text>
          {from}
        </Text>
        <Glyph name="arrow-right" size={13} color={theme.colors.muted} />
        <Text style={[styles.legendText, styles.legendEnd]} numberOfLines={1}>
          <Text style={{ color: '#13293d' }}>{'● '}</Text>
          {to}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', borderRadius: Math.max(8, Number(theme.radius) || 8) + 4, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border, backgroundColor: '#ffffff', marginVertical: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8 },
  title: { color: theme.colors.heading, fontWeight: '600', fontSize: fs(15), flexShrink: 1 },
  map: { width: '100%', position: 'relative', backgroundColor: '#f3f6f9', overflow: 'hidden' },
  pinWrap: { position: 'absolute', width: 0, height: 0, alignItems: 'center', overflow: 'visible' },
  pin: { position: 'absolute', top: -13, left: -13, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#ffffff' },
  pinLabel: { position: 'absolute', top: 15, left: -60, width: 120, alignItems: 'center' },
  pinLabelText: { fontSize: fs(11), fontWeight: '700', backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden' },
  emptyWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 16 },
  empty: { color: theme.colors.muted, fontSize: fs(13), textAlign: 'center', backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, overflow: 'hidden' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderTopWidth: 1, borderTopColor: theme.colors.border },
  legendText: { fontSize: fs(13), color: theme.colors.text, flexShrink: 1, fontWeight: '500' },
  legendEnd: { textAlign: 'right' },
});
