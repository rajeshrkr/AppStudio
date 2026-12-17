import { TextInput } from 'react-native';
import { theme } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import FieldFrame, { fieldStyles } from './FieldFrame';
import { useVisibility } from './useVisibility';

const KEYBOARD = { number: 'numeric', email: 'email-address', phone: 'phone-pad' };

/** Text input (FR-CMP-010). Value lives in the screen store; style comes from the design (Design JSON 1.1). */
export default function TextBox({
  testID,
  label,
  placeholder,
  value,
  inputType = 'text',
  maxLength,
  required = false,
  readOnly = false,
  helpText,
  error = null,
  visible = true,
  enabled = true,
  responsive = 'all',
  layoutWidth,
  style,
  onChangeText,
  onFocus,
  onBlur,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  if (!show) return null;
  const { container, text, placeholderColor } = splitStyle(style);
  const multiline = inputType === 'multiline';
  const editable = enabled && !readOnly;
  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        style={[
          fieldStyles.control,
          fieldStyles.controlText,
          multiline && { minHeight: 96, paddingTop: theme.spacing.sm, textAlignVertical: 'top' },
          error && fieldStyles.invalid,
          !editable && fieldStyles.readOnly,
          container,
          text,
        ]}
        placeholder={placeholder}
        placeholderTextColor={placeholderColor || theme.colors.muted}
        value={value == null ? '' : String(value)}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        editable={editable}
        maxLength={maxLength}
        multiline={multiline}
        keyboardType={KEYBOARD[inputType] || 'default'}
        secureTextEntry={inputType === 'password'}
        autoCapitalize={inputType === 'email' ? 'none' : 'sentences'}
      />
    </FieldFrame>
  );
}
