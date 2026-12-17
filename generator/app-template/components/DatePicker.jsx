import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { theme } from '../theme/theme';
import { displayDateValue, parseDateValue, splitStyle, toDateValue } from '../services/runtime';
import FieldFrame, { fieldStyles } from './FieldFrame';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';

/**
 * Date / time picker (FR-CMP-018) using @react-native-community/datetimepicker (OD-05).
 * The value is ISO text ("2026-10-23", "14:30" or "2026-10-23T14:30"); web builds use DatePicker.web.jsx.
 * Android shows the system dialog; "datetime" asks for the date, then the time.
 */
export default function DatePicker({
  testID,
  label,
  value,
  mode = 'date',
  min,
  max,
  displayFormat = 'dd-MMM-yyyy',
  placeholder,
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
  const [step, setStep] = useState(null); // 'date' | 'time' while the system dialog is open
  const [draft, setDraft] = useState(null);
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container, text } = splitStyle(style);
  const editable = enabled && !readOnly;
  const shown = displayDateValue(value, mode, displayFormat);
  const current = parseDateValue(value, mode) || new Date();
  const bound = (b) => (b === 'today' ? new Date() : parseDateValue(b, mode === 'time' ? 'time' : 'date') || undefined);

  const open = () => {
    if (!editable) return;
    setDraft(current);
    setStep(mode === 'time' ? 'time' : 'date');
  };

  const onPicked = (event, picked) => {
    if (event.type !== 'set' || !picked) {
      setStep(null);
      return;
    }
    if (mode === 'datetime' && step === 'date') {
      const next = new Date(picked);
      next.setHours(current.getHours(), current.getMinutes());
      setDraft(next);
      setStep(Platform.OS === 'android' ? 'time' : null);
      if (Platform.OS !== 'android') onChange && onChange(toDateValue(next, mode));
      return;
    }
    let next = picked;
    if (mode === 'datetime' && draft) {
      next = new Date(draft);
      next.setHours(picked.getHours(), picked.getMinutes());
    }
    setStep(null);
    if (onChange) onChange(toDateValue(next, mode));
  };

  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={mode === 'time' ? 'Opens a time picker' : 'Opens a date picker'}
          onPress={open}
          disabled={!editable}
          style={[
            fieldStyles.control,
            { flex: 1, flexDirection: 'row', alignItems: 'center' },
            error && fieldStyles.invalid,
            !editable && fieldStyles.readOnly,
            container,
          ]}
        >
          <Text style={[fieldStyles.controlText, { flex: 1 }, !shown && fieldStyles.placeholder, text]} numberOfLines={1}>
            {shown || placeholder || (mode === 'time' ? 'Select time' : 'Select date')}
          </Text>
          <Glyph name={mode === 'time' ? 'clock' : 'calendar-event'} size={16} color={theme.colors.muted} />
        </Pressable>
        {shown && !required && editable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Clear ${label || 'date'}`}
            hitSlop={8}
            onPress={() => onChange && onChange(null)}
            style={{ padding: 8 }}
          >
            <Glyph name="x-circle-fill" size={16} color={theme.colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {step ? (
        <DateTimePicker
          value={step === 'time' && draft ? draft : current}
          mode={step}
          is24Hour
          minimumDate={step === 'date' ? bound(min) : undefined}
          maximumDate={step === 'date' ? bound(max) : undefined}
          onChange={onPicked}
        />
      ) : null}
    </FieldFrame>
  );
}
