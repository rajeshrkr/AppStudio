import { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import { Glyph } from './Icon';
import { useVisibility } from './useVisibility';
import { componentLayout } from './responsiveDesign';

/**
 * Search Box (CR-002): text input with a search icon and clear button. `onSearch({ value })` fires when typing
 * pauses for `debounceMs` (and the text has at least `minLength` characters, or is empty), or on submit.
 */
export default function SearchBox({
  testID,
  value = '',
  placeholder = 'Search...',
  debounceMs = 300,
  minLength = 0,
  visible = true,
  enabled = true,
  responsive = 'all',
  layoutWidth,
  style,
  onChangeText,
  onSearch,
}) {
  const show = useVisibility(visible, responsive, layoutWidth);
  const first = useRef(true);
  const text = value === null || value === undefined ? '' : String(value);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    if (!onSearch || (text.length > 0 && text.length < minLength)) return undefined;
    const timer = setTimeout(() => onSearch({ value: text }), debounceMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  if (!show) return null;
  const { container, text: textStyle, placeholderColor } = splitStyle(style);
  return (
    <View style={[styles.box, !enabled && styles.disabled, container]}>
      <Glyph name="search" size={16} color={theme.colors.muted} />
      <TextInput
        testID={testID}
        accessibilityRole="search"
        accessibilityLabel={placeholder}
        style={[styles.input, textStyle]}
        value={text}
        placeholder={placeholder}
        placeholderTextColor={placeholderColor || theme.colors.muted}
        editable={enabled}
        returnKeyType="search"
        onChangeText={(next) => onChangeText && onChangeText(next)}
        onSubmitEditing={() => onSearch && onSearch({ value: text })}
      />
      {text && enabled ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChangeText && onChangeText('')} style={styles.clearButton}>
          <Glyph name="x-circle-fill" size={16} color={theme.colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    ...componentLayout.field,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 22,
    paddingHorizontal: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    marginVertical: theme.spacing.sm,
  },
  clearButton: { ...componentLayout.action, alignItems: 'center', justifyContent: 'center' },
  disabled: { backgroundColor: theme.colors.altRow },
  // The rounded box shows focus; the browser's own outline is removed on web.
  input: { flex: 1, fontSize: fs(15), color: theme.colors.text, paddingVertical: 8, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null) },
});
