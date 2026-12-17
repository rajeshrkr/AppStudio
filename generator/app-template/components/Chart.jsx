import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { useVisibility } from './useVisibility';

/** SVG text uses the app's sans-serif font on web too (browsers default SVG text to serif). */
const SVG_FONT = Platform.OS === 'web' ? 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' : undefined;

/** Series colours: the project's primary colour first, then a fixed accessible palette. */
export const chartPalette = () => [theme.colors.primary, '#2e9e5b', '#e8891c', '#6f4fd6', '#d6334a', '#0b9fb3', '#8a6d3b', '#5f6f86'];

const shortNumber = (n) => {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(Math.round(n * 100) / 100);
};

/** Rows -> [{ label, value, row }] using labelField / valueField; non-numeric values count as 0. */
export function chartPoints(data, labelField = 'label', valueField = 'value') {
  return (Array.isArray(data) ? data : []).slice(0, 500).map((row) => {
    const v = Number(row && row[valueField]);
    return { label: String(row && row[labelField] !== undefined && row[labelField] !== null ? row[labelField] : ''), value: Number.isFinite(v) ? v : 0, row };
  });
}

/** SVG arc path for a pie / donut slice. */
function arcPath(cx, cy, r, inner, start, end) {
  const sweep = end - start >= Math.PI * 2 ? Math.PI * 2 - 0.0001 : end - start;
  const e = start + sweep;
  const large = sweep > Math.PI ? 1 : 0;
  const p = (radius, a) => `${cx + radius * Math.cos(a)} ${cy + radius * Math.sin(a)}`;
  if (!inner) return `M${cx} ${cy}L${p(r, start)}A${r} ${r} 0 ${large} 1 ${p(r, e)}Z`;
  return `M${p(r, start)}A${r} ${r} 0 ${large} 1 ${p(r, e)}L${p(inner, e)}A${inner} ${inner} 0 ${large} 0 ${p(inner, start)}Z`;
}

/** Chart (CR-002): bar, line, pie or donut from rows (static or bound to a data source), drawn with react-native-svg. */
export default function Chart({
  testID,
  chartType = 'bar',
  title,
  data,
  labelField = 'label',
  valueField = 'value',
  height = 220,
  showValues = false,
  showLegend = true,
  loading = false,
  error = null,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  onPointPress,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const [width, setWidth] = useState(0);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const points = chartPoints(data, labelField, valueField);
  const colors = chartPalette();
  const textColor = text.color || theme.colors.muted;
  const round = chartType === 'pie' || chartType === 'donut';

  let body = null;
  if (loading) body = <ActivityIndicator color={theme.colors.primary} style={{ height }} />;
  else if (error) body = <Text style={[styles.message, { height }]}>{error}</Text>;
  else if (points.length === 0) body = <Text style={[styles.message, { height }]}>No data.</Text>;
  else if (width > 0 && round) {
    const total = points.reduce((s, p) => s + Math.max(p.value, 0), 0) || 1;
    const size = Math.min(height, width);
    const r = size / 2 - 4;
    let angle = -Math.PI / 2;
    body = (
      <View style={styles.roundRow}>
        <Svg width={size} height={size}>
          {points.map((p, i) => {
            const a = (Math.max(p.value, 0) / total) * Math.PI * 2;
            const d = arcPath(size / 2, size / 2, r, chartType === 'donut' ? r * 0.58 : 0, angle, angle + a);
            angle += a;
            return (
              <Path
                key={i}
                d={d}
                fill={colors[i % colors.length]}
                stroke="#ffffff"
                strokeWidth={1}
                onPress={onPointPress ? () => onPointPress({ row: p.row, index: i }) : undefined}
              />
            );
          })}
          {chartType === 'donut' && showValues ? (
            <SvgText fontFamily={SVG_FONT} x={size / 2} y={size / 2 + 6} fontSize={18} fontWeight="700" fill={theme.colors.heading} textAnchor="middle">
              {shortNumber(total)}
            </SvgText>
          ) : null}
        </Svg>
        {showLegend ? (
          <View style={styles.legend}>
            {points.map((p, i) => (
              <Pressable key={i} style={styles.legendItem} onPress={onPointPress ? () => onPointPress({ row: p.row, index: i }) : undefined}>
                <View style={[styles.swatch, { backgroundColor: colors[i % colors.length] }]} />
                <Text style={[styles.legendText, { color: textColor }]} numberOfLines={1}>
                  {p.label}
                  {showValues ? ` · ${shortNumber(p.value)} (${Math.round((Math.max(p.value, 0) / total) * 100)}%)` : ''}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    );
  } else if (width > 0) {
    const pad = { left: 36, right: 8, top: showValues ? 16 : 8, bottom: 22 };
    const w = width - pad.left - pad.right;
    const h = height - pad.top - pad.bottom;
    const max = Math.max(...points.map((p) => p.value), 0);
    const min = Math.min(...points.map((p) => p.value), 0);
    const span = max - min || 1;
    const y = (v) => pad.top + h - ((v - min) / span) * h;
    const step = w / points.length;
    const ticks = [min, min + span / 2, max];
    const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(w / 44))));
    body = (
      <Svg width={width} height={height}>
        {ticks.map((t, i) => (
          <G key={i}>
            <Line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={theme.colors.border} strokeWidth={1} />
            <SvgText fontFamily={SVG_FONT} x={pad.left - 4} y={y(t) + 4} fontSize={10} fill={textColor} textAnchor="end">
              {shortNumber(t)}
            </SvgText>
          </G>
        ))}
        {chartType === 'line' ? (
          <Polyline
            points={points.map((p, i) => `${pad.left + step * i + step / 2},${y(p.value)}`).join(' ')}
            fill="none"
            stroke={colors[0]}
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
        ) : null}
        {points.map((p, i) => {
          const cx = pad.left + step * i + step / 2;
          const press = onPointPress ? () => onPointPress({ row: p.row, index: i }) : undefined;
          return (
            <G key={i}>
              {chartType === 'line' ? (
                <Circle cx={cx} cy={y(p.value)} r={4} fill="#ffffff" stroke={colors[0]} strokeWidth={2} onPress={press} />
              ) : (
                <Rect
                  x={cx - (step * 0.62) / 2}
                  y={Math.min(y(p.value), y(0))}
                  width={step * 0.62}
                  height={Math.max(Math.abs(y(0) - y(p.value)), 1)}
                  rx={3}
                  fill={colors[0]}
                  onPress={press}
                />
              )}
              {showValues ? (
                <SvgText fontFamily={SVG_FONT} x={cx} y={y(p.value) - 5} fontSize={10} fill={theme.colors.heading} textAnchor="middle">
                  {shortNumber(p.value)}
                </SvgText>
              ) : null}
              {i % labelEvery === 0 ? (
                <SvgText fontFamily={SVG_FONT} x={cx} y={height - 6} fontSize={10} fill={textColor} textAnchor="middle">
                  {p.label.length > 8 ? `${p.label.slice(0, 7)}…` : p.label}
                </SvgText>
              ) : null}
            </G>
          );
        })}
      </Svg>
    );
  }

  return (
    <View
      testID={testID}
      accessibilityRole="image"
      accessibilityLabel={title || 'Chart'}
      style={[styles.card, container]}
      onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width) - 2 * theme.spacing.md)}
    >
      {title ? <Text style={[styles.title, text]}>{title}</Text> : null}
      <View style={{ minHeight: round ? undefined : height }}>{body}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    marginVertical: theme.spacing.sm,
  },
  title: { fontSize: fs(14), fontWeight: '600', color: theme.colors.heading, marginBottom: theme.spacing.sm },
  message: { color: theme.colors.muted, textAlign: 'center', textAlignVertical: 'center', paddingTop: 40 },
  roundRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: theme.spacing.md },
  legend: { flex: 1, minWidth: 120, gap: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontSize: fs(12), flexShrink: 1 },
});
