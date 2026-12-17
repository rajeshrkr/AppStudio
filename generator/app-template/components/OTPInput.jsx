import { useRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { theme } from '../theme/theme';
import { useVisibility } from './useVisibility';
import { ui, useResponsiveComponent } from './responsiveDesign';

/** One accessible input powers all cells, so SMS autofill, paste and backspace work naturally. */
export default function OTPInput({ testID, label = 'Verification code', value = '', length = 6, codeType = 'numeric', secure = false, required = true, autoFocus = false, autoSubmit = true, cellSize = 46, placeholder = '', error, readOnly = false, enabled = true, visible = true, responsive = 'all', layoutWidth, style, onChange, onComplete }) {
  const input = useRef(null);
  const { contentWidth } = useResponsiveComponent();
  const show = useVisibility(visible, responsive, layoutWidth);
  const count = Math.max(1, Math.min(12, Math.trunc(Number(length) || 6)));
  const requestedSize = Math.max(28, Math.min(72, Number(cellSize) || 46));
  const gap = count > 8 ? 3 : 6;
  const size = Math.max(20, Math.min(requestedSize, Math.floor((contentWidth - gap * (count - 1)) / count)));
  const normalize = (v) => (codeType === 'numeric' ? String(v).replace(/\D/g, '') : String(v).replace(/[^a-zA-Z0-9]/g, '')).slice(0, count);
  const current = normalize(value ?? '');
  const editable = enabled && !readOnly;
  const handleChange = (raw) => {
    const next = normalize(raw);
    onChange?.(next);
    if (autoSubmit && next.length === count && current !== next) onComplete?.(next);
  };
  if (!show) return null;
  return <View style={[{ paddingVertical: 6 }, style]} testID={testID}>
    {!!label && <Text style={{ color: theme.colors.text, marginBottom: 8 }}>{label}{required ? ' *' : ''}</Text>}
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${count} character code`} accessibilityHint="Double tap to enter the verification code" disabled={!editable} onPress={() => input.current?.focus()} style={{ flexDirection: 'row', flexWrap: 'nowrap', gap, width: '100%', justifyContent: 'center' }}>
      {Array.from({ length: count }, (_, i) => <View key={i} style={{ width: size, height: size, borderWidth: 1, borderColor: error ? '#dc2626' : '#94a3b8', borderRadius: ui.radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}><Text style={{ fontSize: Math.min(20, size * 0.48), color: '#0f172a' }}>{current[i] ? (secure ? '•' : current[i]) : placeholder}</Text></View>)}
    </Pressable>
    <TextInput ref={input} testID={`${testID || 'otp'}-input`} accessibilityLabel={label} value={current} onChangeText={handleChange} editable={editable} autoFocus={autoFocus} maxLength={count} keyboardType={codeType === 'numeric' ? 'number-pad' : 'default'} textContentType="oneTimeCode" autoComplete="one-time-code" autoCapitalize="none" autoCorrect={false} caretHidden={false} style={{ width: 1, height: 1, opacity: 0, padding: 0, position: 'absolute', bottom: 0 }} />
    {!!error && <Text style={{ color: '#dc2626', marginTop: 4 }}>{String(error)}</Text>}
  </View>;
}
