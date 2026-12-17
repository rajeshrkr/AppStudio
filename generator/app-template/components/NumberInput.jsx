import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { theme } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import FieldFrame, { fieldStyles } from './FieldFrame';
import { useVisibility } from './useVisibility';

/** Groups the integer digits: indian 12,34,567 / international 1,234,567 / none. */
function groupDigits(digits, grouping) {
  if (grouping === 'none' || digits.length <= 3) return digits;
  if (grouping === 'international') return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

/** Display text for a number value ("12,345.50"); empty for null. */
export function formatNumber(value, { decimals = 2, grouping = 'indian' } = {}) {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return '';
  const n = Number(value);
  const fixed = Math.abs(n).toFixed(Math.max(0, Math.min(6, Number(decimals) || 0)));
  const [int, frac] = fixed.split('.');
  return `${n < 0 ? '-' : ''}${groupDigits(int, grouping)}${frac ? `.${frac}` : ''}`;
}

/** Number typed by the user ("1,234.5" -> 1234.5); null when empty or not a number. */
export function parseNumber(text) {
  const clean = String(text ?? '')
    .replace(/[,\s]/g, '')
    .replace(/[^\d.-]/g, '');
  if (clean === '' || clean === '-' || clean === '.') return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

/**
 * Number / Currency input: the value in the screen store is a number (or null). While typing the raw text is
 * kept; on blur it is shown grouped with the chosen decimals, with a currency symbol or % sign.
 */
export default function NumberInput({
  testID,
  label,
  placeholder = '0',
  value,
  format = 'number',
  currencySymbol = '₹',
  decimals = 2,
  grouping = 'indian',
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
  onBlur,
}) {
  const [draft, setDraft] = useState(null);
  const show = useVisibility(visible, responsive, layoutWidth);
  useEffect(() => {
    if (draft !== null && parseNumber(draft) !== (value ?? null)) setDraft(null);
    // Value changed from outside (data source, Set property, Reset form): show the formatted value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  if (!show) return null;
  const { container, text, placeholderColor } = splitStyle(style);
  const editable = enabled && !readOnly;
  const shown = draft !== null ? draft : formatNumber(value, { decimals, grouping });
  const prefix = format === 'currency' ? currencySymbol : '';
  const suffix = format === 'percent' ? '%' : '';
  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <View
        style={[
          fieldStyles.control,
          { flexDirection: 'row', alignItems: 'center', gap: 6 },
          error && fieldStyles.invalid,
          !editable && fieldStyles.readOnly,
          container,
        ]}
      >
        {prefix ? <Text style={[fieldStyles.controlText, { color: theme.colors.muted }]}>{prefix}</Text> : null}
        <TextInput
          testID={testID}
          accessibilityLabel={label}
          style={[
            fieldStyles.controlText,
            {
              flex: 1,
              minWidth: 0,
              textAlign: 'right',
              paddingVertical: 8,
              outlineStyle: 'none',
            },
            text,
          ]}
          placeholder={placeholder}
          placeholderTextColor={placeholderColor || theme.colors.muted}
          keyboardType={Number(decimals) > 0 ? 'decimal-pad' : 'number-pad'}
          editable={editable}
          value={shown}
          onChangeText={(t) => {
            setDraft(t);
            if (onChange) onChange(parseNumber(t));
          }}
          onBlur={() => {
            setDraft(null);
            if (onBlur) onBlur({ value: value ?? null });
          }}
        />
        {suffix ? <Text style={[fieldStyles.controlText, { color: theme.colors.muted }]}>{suffix}</Text> : null}
      </View>
    </FieldFrame>
  );
}
