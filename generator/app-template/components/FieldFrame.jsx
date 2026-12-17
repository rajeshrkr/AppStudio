import { StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { componentLayout } from './responsiveDesign';

/**
 * Shared label / help / error frame used by every input component (TextBox, Dropdown, ListBox ...).
 * One place controls how labels, required markers, help text and validation messages look.
 */
export default function FieldFrame({ label, required = false, helpText, error, containerStyle, textStyle, children }) {
  return (
    <View style={[styles.wrapper, containerStyle]} accessibilityLabel={label || undefined}>
      {label ? (
        <Text style={[styles.label, textStyle && textStyle.color ? { color: textStyle.color } : null]}>
          {label}
          {required ? <Text style={styles.required}> *</Text> : null}
        </Text>
      ) : null}
      {children}
      {error ? <Text style={styles.error}>{error}</Text> : helpText ? <Text style={styles.help}>{helpText}</Text> : null}
    </View>
  );
}

// App Theme input style: outlined (default), filled (soft background, no border) or underline (bottom line only).
const INPUT = (theme.input && theme.input.style) || 'outlined';
const INPUT_LOOK = {
  outlined: { borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
  filled: { borderWidth: 1, borderColor: 'transparent', backgroundColor: theme.colors.primarySoft },
  underline: { borderWidth: 0, borderBottomWidth: 1, borderColor: theme.colors.border, backgroundColor: 'transparent', paddingHorizontal: 2 },
};

export const fieldStyles = StyleSheet.create({
  control: {
    ...componentLayout.field,
    borderRadius: theme.input ? theme.input.radius : theme.radius,
    paddingHorizontal: theme.spacing.md,
    justifyContent: 'center',
    ...(INPUT_LOOK[INPUT] || INPUT_LOOK.outlined),
  },
  controlText: { fontSize: fs(15), color: theme.colors.text },
  placeholder: { color: theme.colors.muted },
  invalid: { borderColor: theme.colors.danger },
  readOnly: { backgroundColor: theme.colors.altRow },
});

const styles = StyleSheet.create({
  wrapper: { marginVertical: theme.spacing.sm, minWidth: 0, maxWidth: '100%' },
  label: { fontSize: fs(13), fontWeight: '600', color: theme.colors.heading, marginBottom: 4 },
  required: { color: theme.colors.danger },
  error: { color: theme.colors.danger, fontSize: fs(12), marginTop: 4 },
  help: { color: theme.colors.muted, fontSize: fs(12), marginTop: 4 },
});
