import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Polyline, Rect } from 'react-native-svg';
import { splitStyle } from '../services/runtime';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';
import { theme, fs } from '../theme/theme';
import { H, LANES, ROADS, ROUTES, W, clamp, pointAlong, pts } from '../services/trackingRoute';

/**
 * Tracking Map (Increment 80): a drawn street map with the route from the start (restaurant, warehouse ...)
 * to the destination, and the rider / vehicle at `progress` percent of the way. No map library and no API key:
 * drawn with react-native-svg. Bind `progress`, `etaText` and the labels to a data source; set `refreshSeconds`
 * and the onTick event (e.g. Refresh data) to update it while the screen is open. Ticking stops at 100%.
 */
/** A marker placed on the map in map units (the map keeps its 3:2 shape, so percentages line up). */
function Marker({ at, size, children, testID }) {
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={[styles.marker, { left: `${(at[0] / W) * 100}%`, top: `${(at[1] / H) * 100}%`, width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2 }]}
    >
      {children}
    </View>
  );
}

export default function TrackingMap({
  testID,
  progress = 0,
  routeNo = 1,
  restaurantLabel = 'Restaurant',
  homeLabel = 'Home',
  riderLabel = '',
  etaText = '',
  showRider = true,
  refreshSeconds = 0,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  onTick,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const pct = clamp(Number(progress) || 0, 0, 100);
  const every = clamp(Number(refreshSeconds) || 0, 0, 3600);
  const tickRef = useRef(onTick);
  tickRef.current = onTick;

  // Auto refresh: call onTick every `refreshSeconds` while visible and not yet at the destination.
  useEffect(() => {
    if (!show || !every || pct >= 100) return undefined;
    let n = 0;
    const timer = setInterval(() => {
      n += 1;
      if (tickRef.current) tickRef.current({ tick: n, progress: pct });
    }, every * 1000);
    return () => clearInterval(timer);
  }, [show, every, pct >= 100]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!show) return null;
  const { container } = splitStyle(style);
  const route = ROUTES[routeNo] || ROUTES[1];
  const { point, done } = pointAlong(route, pct / 100);
  const color = theme.colors.primary;
  const start = route[0];
  const end = route[route.length - 1];

  return (
    <View testID={testID} style={[styles.wrap, container]} accessibilityRole="image" accessibilityLabel={`Map: ${restaurantLabel} to ${homeLabel}, ${Math.round(pct)}% of the way`}>
      <View style={styles.map}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} style={StyleSheet.absoluteFill}>
          <Rect x="0" y="0" width={W} height={H} fill="#f4f1ea" />
          <Rect x="165" y="125" width="70" height="50" rx="6" fill="#d9ecd2" />
          <Rect x="75" y="125" width="20" height="50" rx="4" fill="#d9ecd2" />
          <Path d="M0 225 C 90 205, 170 240, 260 214 S 340 222, 360 206 L 360 240 L 0 240 Z" fill="#cfe3f3" />
          {[...ROADS, ...LANES].map((r, i) => (
            <Polyline key={`c${i}`} points={pts(r)} fill="none" stroke="#e2dccd" strokeWidth={i < ROADS.length ? 13 : 8} strokeLinecap="round" />
          ))}
          {[...ROADS, ...LANES].map((r, i) => (
            <Polyline key={`r${i}`} points={pts(r)} fill="none" stroke="#ffffff" strokeWidth={i < ROADS.length ? 10 : 5} strokeLinecap="round" />
          ))}
          <Polyline points={pts(route)} fill="none" stroke={color} strokeOpacity="0.35" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <Polyline points={pts(done)} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={start[0]} cy={start[1]} r="5" fill={color} />
          <Circle cx={end[0]} cy={end[1]} r="5" fill="#13293d" />
        </Svg>
        <Marker at={start} size={30} testID={testID ? `${testID}-start` : undefined}>
          <View style={[styles.pin, { backgroundColor: color }]}>
            <Glyph name="shop" size={15} color="#ffffff" />
          </View>
        </Marker>
        <Marker at={end} size={30} testID={testID ? `${testID}-end` : undefined}>
          <View style={[styles.pin, { backgroundColor: '#13293d' }]}>
            <Glyph name="house-door-fill" size={15} color="#ffffff" />
          </View>
        </Marker>
        {showRider ? (
          <Marker at={point} size={34} testID={testID ? `${testID}-rider` : undefined}>
            <View style={[styles.rider, { borderColor: color }]}>
              <Glyph name="scooter" size={18} color={color} />
            </View>
          </Marker>
        ) : null}
        {etaText ? (
          <View style={styles.eta} pointerEvents="none">
            <Text style={styles.etaText} numberOfLines={1}>
              {String(etaText)}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.legend}>
        <Text style={styles.legendText} numberOfLines={1}>
          <Text style={{ color }}>{'● '}</Text>
          {restaurantLabel}
        </Text>
        {showRider && riderLabel ? (
          <Text style={styles.legendText} numberOfLines={1}>
            {riderLabel}
          </Text>
        ) : null}
        <Text style={styles.legendText} numberOfLines={1}>
          <Text style={{ color: '#13293d' }}>{'● '}</Text>
          {homeLabel}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: Math.max(8, Number(theme.radius) || 8) + 4, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border, backgroundColor: '#ffffff', marginVertical: 4 },
  map: { width: '100%', aspectRatio: W / H, position: 'relative' },
  marker: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  pin: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#ffffff' },
  rider: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff', borderWidth: 2 },
  eta: { position: 'absolute', left: 8, top: 8, backgroundColor: 'rgba(19,41,61,0.88)', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10, maxWidth: '80%' },
  etaText: { color: '#ffffff', fontSize: fs(12), fontWeight: '600' },
  legend: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingHorizontal: 10, paddingVertical: 8 },
  legendText: { fontSize: fs(12), color: theme.colors.muted, flexShrink: 1 },
});
