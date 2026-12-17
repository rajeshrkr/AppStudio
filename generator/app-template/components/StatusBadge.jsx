import { Pressable, StyleSheet, Text, View } from 'react-native';
import { splitStyle } from '../services/runtime';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';
import { fs } from '../theme/theme';

/** Colours per tone: background, text. */
export const TONES = {
  success: ['#e3f6ec', '#11734a'],
  warning: ['#fff4dc', '#8a5a00'],
  danger: ['#fdecef', '#b4233a'],
  info: ['#e6eefa', '#1a5fd0'],
  neutral: ['#eef1f5', '#4b5a70'],
};

const AUTO_WORDS = [
  ['success', /^(approved|active|done|complete(d)?|success(ful)?|paid|closed|resolved|delivered|yes|ok|pass(ed)?)$/],
  ['danger', /^(rejected|failed|error|cancel(l)?ed|overdue|blocked|expired|inactive|no|declined)$/],
  ['warning', /^(pending|waiting|on hold|hold|draft|in review|review|due|partial|submitted)$/],
  ['success', /^(approved|completed|released|verified|accepted|maintenance complete|quality released)$/],
  ['danger', /^(rejected|quality failed|critical|escalated|scrapped)$/],
  ['warning', /^(pending approval|pending_approval|quality hold|quality_hold|maintenance required|maintenance_required|awaiting inspection|under review)$/],
  ['info', /^(in_progress|under inspection|inspection in progress|work in progress)$/],
  ['info', /^(new|open|in progress|progress|assigned|scheduled|started|processing)$/],
  // Visits / attendance (gate in, host, meeting, gate out).
  ['success', /^(checked out|signed out|visit completed)$/],
  ['warning', /^(registered|expected|ready to leave|awaiting gate out)$/],
  ['info', /^(checked in|signed in|on site|arrived|with host|in meeting|meeting)$/],
  // Orders and deliveries.
  ['info', /^(order placed|order accepted|accepted by restaurant|preparing|preparing your food|ready for pickup|on the way|out for delivery|picked up)$/],
];

/** The tone for a status word when the design says "auto" (Approved -> success, Pending -> warning ...). */
export function toneFor(value, tone = 'auto') {
  if (tone && tone !== 'auto' && TONES[tone]) return tone;
  const word = String(value ?? '')
    .trim()
    .toLowerCase();
  const hit = AUTO_WORDS.find(([, re]) => re.test(word));
  return hit ? hit[0] : 'neutral';
}

/** Status Badge / Chip: a coloured pill for a status value (static or bound to a data source). */
export default function StatusBadge({ testID, value = '', tone = 'auto', size = 'md', icon, visible = true, responsive = 'all', layoutWidth, style, onPress }) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const [bg, fg] = TONES[toneFor(value, tone)];
  const small = size === 'sm';
  const body = (
    <View style={[styles.pill, small && styles.small, { backgroundColor: bg }, container]}>
      {icon ? <Glyph name={icon} size={small ? 11 : 13} color={fg} /> : null}
      <Text style={[styles.text, small && styles.smallText, { color: fg }, text]} numberOfLines={1}>
        {value == null ? '' : String(value)}
      </Text>
    </View>
  );
  return (
    <View testID={testID} style={styles.wrapper}>
      {onPress ? (
        <Pressable accessibilityRole="button" accessibilityLabel={String(value ?? '')} onPress={() => onPress({ value })}>
          {body}
        </Pressable>
      ) : (
        body
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flexDirection: 'row', marginVertical: 4 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 12,
    alignSelf: 'flex-start',
  },
  small: { paddingVertical: 2, paddingHorizontal: 8 },
  text: { fontSize: fs(13), fontWeight: '600' },
  smallText: { fontSize: fs(11) },
});
