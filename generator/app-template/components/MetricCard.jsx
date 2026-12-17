import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';

export function formatMetric(value, format) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (format === 'text' || !Number.isFinite(n)) return String(value);
  if (format === 'currency') return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (format === 'percent') return `${n.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
  return n.toLocaleString();
}

/** Long values step down in size so they fit narrow cards on every platform (auto-shrink is native-only). */
const valueSize = (shown) => (shown.length > 13 ? { fontSize: fs(17) } : shown.length > 9 ? { fontSize: fs(20) } : null);

/** KPI / Metric Card (CR-002): a headline number with icon and optional change indicator. */
export default function MetricCard({
  testID,
  title,
  value,
  format = 'number',
  prefix = '',
  suffix = '',
  icon,
  trend,
  trendLabel,
  positiveIsGood = true,
  loading = false,
  error = null,
  visible = true,
  responsive = 'all',
  layoutWidth,
  style,
  onPress,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const t = Number(trend);
  const hasTrend = trend !== null && trend !== undefined && trend !== '' && Number.isFinite(t);
  const good = hasTrend && (t === 0 || t > 0 === positiveIsGood);
  const Wrapper = onPress ? Pressable : View;
  return (
    <Wrapper testID={testID} accessibilityRole={onPress ? 'button' : 'summary'} onPress={onPress} style={[styles.card, container]}>
      <View style={styles.head}>
        <Text style={[styles.title, text.color ? { color: text.color } : null]} numberOfLines={1}>
          {title}
        </Text>
        {icon ? (
          <View style={styles.iconWrap}>
            <Glyph name={icon} size={18} color={theme.colors.primary} />
          </View>
        ) : null}
      </View>
      {loading ? (
        <ActivityIndicator color={theme.colors.primary} style={styles.loading} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <Text style={[styles.value, valueSize(`${prefix}${formatMetric(value, format)}${suffix}`), text]} numberOfLines={1} adjustsFontSizeToFit>
          {prefix}
          {formatMetric(value, format)}
          {suffix}
        </Text>
      )}
      {hasTrend ? (
        <View style={styles.trendRow}>
          <Glyph name={t >= 0 ? 'arrow-up-right' : 'arrow-down-right'} size={12} color={good ? '#2e9e5b' : theme.colors.danger} />
          <Text
            style={[styles.trend, { color: good ? '#2e9e5b' : theme.colors.danger }]}
          >{`${t > 0 ? '+' : ''}${t.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`}</Text>
          {trendLabel ? <Text style={styles.trendLabel}>{trendLabel}</Text> : null}
        </View>
      ) : null}
    </Wrapper>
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
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm },
  title: { flex: 1, fontSize: fs(13), color: theme.colors.muted, fontWeight: '600' },
  iconWrap: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  value: { fontSize: fs(26), fontWeight: '700', color: theme.colors.heading, marginTop: 4 },
  loading: { alignSelf: 'flex-start', marginTop: 10 },
  error: { color: theme.colors.danger, fontSize: fs(12), marginTop: 6 },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  trend: { fontSize: fs(12), fontWeight: '600' },
  trendLabel: { fontSize: fs(12), color: theme.colors.muted },
});
