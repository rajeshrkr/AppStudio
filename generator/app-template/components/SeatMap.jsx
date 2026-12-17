import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { buildSeatLayout, parseSeatValue, seatFit, selectionSummary, toggleSeat } from '../services/seatLayout';
import FieldFrame from './FieldFrame';
import { useVisibility } from './useVisibility';

const SOLD_FILL = '#D5D9E0';
const SOLD_TEXT = '#8A93A3';

/**
 * Seat Map: pick seats on a theatre / bus / hall layout. Seats come from a stored procedure (one row per seat:
 * code, row, number, status, class, price). `value` is the selected seat codes as text, "C5,C6".
 * onChange(value, selectedSeatRows).
 */
export default function SeatMap({
  testID,
  label,
  seats,
  seatField = 'SeatCode',
  rowField = 'RowLabel',
  numberField = 'SeatNo',
  statusField = 'Status',
  classField = 'SeatClass',
  priceField = 'Price',
  aisleAfter = '',
  maxSelections = 6,
  screenLabel = 'All eyes this way please',
  showLegend = true,
  showSummary = true,
  currency = '₹',
  value,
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
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const layout = useMemo(
    () => buildSeatLayout(seats, { seat: seatField, row: rowField, no: numberField, status: statusField, cls: classField, price: priceField }, aisleAfter),
    [seats, seatField, rowField, numberField, statusField, classField, priceField, aisleAfter],
  );
  const [notice, setNotice] = useState('');
  const [boxWidth, setBoxWidth] = useState(0);
  if (!show) return null;
  const fit = seatFit(layout, boxWidth || (Number(layoutWidth) > 0 ? Number(layoutWidth) - 32 : 340));
  const { container, text } = splitStyle(style);
  // A seat sold meanwhile (map reloaded) is no longer counted as selected.
  const selected = parseSeatValue(value).filter((c) => layout.seats.has(c) && layout.seats.get(c).state === 'available');
  const disabled = !enabled || readOnly;
  const max = Number(maxSelections) > 0 ? Number(maxSelections) : 0;
  const summary = selectionSummary(layout, selected);
  const money = (n) => `${currency}${Number(n).toLocaleString('en-IN')}`;

  const press = (code) => {
    if (disabled || !onChange) return;
    const r = toggleSeat(layout, selected, code, max);
    if (r.refused === 'max') {
      setNotice(`You can select up to ${max} seat${max === 1 ? '' : 's'}.`);
      return;
    }
    if (r.refused === 'booked') {
      setNotice(`Seat ${code} is already sold.`);
      return;
    }
    if (r.refused) {
      setNotice(`Seat ${code} is not available.`);
      return;
    }
    setNotice('');
    onChange(
      r.next.join(','),
      r.next.map((c) => layout.seats.get(c).raw),
    );
  };

  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <View testID={testID} style={[styles.box, error && styles.boxInvalid, container]} onLayout={(e) => setBoxWidth(Math.round(e.nativeEvent.layout.width))}>
        {layout.classes.length === 0 ? <Text style={styles.empty}>No seats to show</Text> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <View>
            {layout.classes.map((cls) => (
              <View key={cls.name || 'all'} style={styles.classBlock}>
                {cls.name || cls.price !== null ? (
                  <View style={styles.classHead}>
                    <Text style={styles.classText}>
                      {[cls.name, cls.price !== null ? money(cls.price) : ''].filter(Boolean).join(' · ')}
                    </Text>
                    <View style={styles.classLine} />
                  </View>
                ) : null}
                {cls.rows.map((row) => (
                  <View key={row.label} style={styles.row} accessibilityRole="list" accessibilityLabel={`Row ${row.label}`}>
                    <Text style={[styles.rowLabel, { width: fit.label }]}>{row.label}</Text>
                    {row.slots.map((slot) => (
                      <View key={slot.no} style={{ marginHorizontal: fit.gap, marginRight: slot.aisle ? fit.gap + fit.aisle : fit.gap }}>
                        {slot.seat ? (
                          <Seat seat={slot.seat} fit={fit} on={selected.includes(slot.seat.code)} disabled={disabled} onPress={press} />
                        ) : (
                          <View style={{ width: fit.seat, height: fit.seat }} />
                        )}
                      </View>
                    ))}
                    <Text style={[styles.rowLabel, { width: fit.label }]}>{row.label}</Text>
                  </View>
                ))}
              </View>
            ))}
            {screenLabel ? (
              <View style={styles.screenWrap}>
                <View style={styles.screen} />
                <Text style={styles.screenText}>{screenLabel}</Text>
              </View>
            ) : null}
          </View>
        </ScrollView>
        {showLegend ? (
          <View style={styles.legend}>
            <Legend sample={styles.seatFree} text="Available" />
            <Legend sample={styles.seatOn} text="Selected" />
            <Legend sample={styles.seatSold} text="Sold" />
            <Legend sample={styles.seatBlocked} text="Not available" />
          </View>
        ) : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {showSummary ? (
          <View style={styles.summary}>
            <Text style={styles.summaryText}>
              {summary.count === 0 ? 'Tap a seat to select it' : `${summary.count} seat${summary.count === 1 ? '' : 's'}: ${summary.codes.join(', ')}`}
            </Text>
            {summary.count > 0 && summary.total > 0 ? <Text style={styles.summaryTotal}>{money(summary.total)}</Text> : null}
          </View>
        ) : null}
      </View>
    </FieldFrame>
  );
}

function Seat({ seat, fit, on, disabled, onPress }) {
  const free = seat.state === 'available';
  const look = on ? styles.seatOn : free ? styles.seatFree : seat.state === 'booked' ? styles.seatSold : styles.seatBlocked;
  const status = on ? 'selected' : free ? 'available' : seat.state === 'booked' ? 'sold' : 'not available';
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`Seat ${seat.code}, ${status}`}
      accessibilityState={{ checked: on, disabled: disabled || (!free && !on) }}
      onPress={() => onPress(seat.code)}
      style={[styles.seat, { width: fit.seat, height: fit.seat, borderTopLeftRadius: Math.round(fit.seat / 3), borderTopRightRadius: Math.round(fit.seat / 3) }, look]}
    >
      <Text style={[styles.seatNo, { fontSize: fs(fit.font) }, on ? styles.seatNoOn : free ? null : styles.seatNoSold]}>{seat.no}</Text>
    </Pressable>
  );
}

function Legend({ sample, text }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSeat, sample]} />
      <Text style={styles.legendText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: 'stretch', overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, backgroundColor: theme.colors.surface, paddingVertical: 10 },
  boxInvalid: { borderColor: theme.colors.danger },
  scroll: { paddingHorizontal: 6, flexGrow: 1, justifyContent: 'center' },
  empty: { color: theme.colors.muted, fontSize: fs(13), textAlign: 'center', paddingVertical: 12 },
  classBlock: { marginBottom: 6 },
  classHead: { flexDirection: 'row', alignItems: 'center', marginVertical: 6, gap: 8 },
  classText: { fontSize: fs(11), color: theme.colors.muted, fontWeight: '600', letterSpacing: 0.3 },
  classLine: { flex: 1, height: 1, backgroundColor: theme.colors.border },
  row: { flexDirection: 'row', alignItems: 'center', marginVertical: 2 },
  rowLabel: { textAlign: 'center', fontSize: fs(10), color: theme.colors.muted, fontWeight: '600' },
  seat: { borderRadius: 4, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  seatFree: { borderColor: theme.colors.primary, backgroundColor: theme.colors.surface },
  seatOn: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary },
  seatSold: { borderColor: SOLD_FILL, backgroundColor: SOLD_FILL },
  seatBlocked: { borderColor: SOLD_FILL, backgroundColor: theme.colors.surface, borderStyle: 'dashed' },
  seatNo: { color: theme.colors.primary, fontWeight: '600' },
  seatNoOn: { color: theme.colors.onPrimary || '#ffffff' },
  seatNoSold: { color: SOLD_TEXT },
  screenWrap: { alignItems: 'center', marginTop: 10 },
  screen: { alignSelf: 'stretch', marginHorizontal: 24, height: 6, borderRadius: 6, backgroundColor: theme.colors.primarySoft || '#DCE6F5', borderTopWidth: 2, borderColor: theme.colors.primary },
  screenText: { marginTop: 4, fontSize: fs(11), color: theme.colors.muted },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 10, paddingHorizontal: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendSeat: { width: 14, height: 14, borderRadius: 3, borderTopLeftRadius: 5, borderTopRightRadius: 5, borderWidth: 1 },
  legendText: { fontSize: fs(11), color: theme.colors.muted },
  notice: { textAlign: 'center', color: theme.colors.danger, fontSize: fs(12), marginTop: 6 },
  summary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderColor: theme.colors.border, marginTop: 10, paddingTop: 8, paddingHorizontal: 12 },
  summaryText: { fontSize: fs(13), color: theme.colors.text, flexShrink: 1 },
  summaryTotal: { fontSize: fs(15), color: theme.colors.text, fontWeight: '700' },
});
