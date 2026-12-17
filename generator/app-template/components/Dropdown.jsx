import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { theme, fs } from '../theme/theme';
import { normalizeItems, splitStyle } from '../services/runtime';
import FieldFrame, { fieldStyles } from './FieldFrame';
import { useVisibility } from './useVisibility';
import Overlay from './Overlay';
import useInsets from './useInsets';
import { componentLayout } from './responsiveDesign';

/**
 * Dropdown (FR-CMP-011) and Cascading Dropdown (FR-CMP-012) - one reusable component.
 * For cascading use, pass `parentValue` (and `cascading`): only items whose parentValue matches are offered (items
 * without a parentValue were filtered by their data source), and the control is disabled until the parent has a value. Built on React Native core only.
 */
export default function Dropdown({
  testID,
  label,
  placeholder = 'Select...',
  options,
  valueField = 'value',
  displayField = 'label',
  value = null,
  cascading = false,
  parentValue = null,
  parentLabel,
  searchable = false,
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
  // The list sheet stays above the phone's navigation bar.
  const insets = useInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const show = useVisibility(visible, responsive, layoutWidth);

  const items = useMemo(() => {
    const all = normalizeItems(options, valueField, displayField);
    if (!cascading) return all;
    if (parentValue === null || parentValue === undefined || parentValue === '') return [];
    // Items that carry no parentValue were already filtered by their data source (parentParam): offer them all.
    if (!all.some((i) => i.parentValue !== undefined && i.parentValue !== null)) return all;
    return all.filter((i) => String(i.parentValue) === String(parentValue));
  }, [options, valueField, displayField, cascading, parentValue]);

  if (!show) return null;
  const { container, text } = splitStyle(style);
  const waitingForParent = cascading && (parentValue === null || parentValue === undefined || parentValue === '');
  const disabled = !enabled || readOnly || waitingForParent;
  const selected = items.find((i) => String(i.value) === String(value));
  const filtered = query ? items.filter((i) => i.label.toLowerCase().includes(query.toLowerCase())) : items;
  const shownPlaceholder = waitingForParent ? `Select ${parentLabel || 'the parent field'} first` : placeholder;

  const choose = (item) => {
    setOpen(false);
    setQuery('');
    if (onChange) onChange(item ? item.value : null, item ? item.raw : null);
  };

  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        aria-disabled={disabled}
        aria-expanded={open}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[fieldStyles.control, styles.row, error && fieldStyles.invalid, disabled && fieldStyles.readOnly, container]}
      >
        <Text style={[fieldStyles.controlText, !selected && fieldStyles.placeholder, styles.flex, text]} numberOfLines={1}>
          {selected ? selected.label : shownPlaceholder}
        </Text>
        <Text style={styles.chevron}>▾</Text>
      </Pressable>

      <Overlay visible={open} onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: theme.spacing.md + insets.bottom }]} onPress={() => {}}>
            <Text style={styles.sheetTitle}>{label || placeholder}</Text>
            {searchable ? (
              <TextInput style={[fieldStyles.control, styles.search]} placeholder="Search..." value={query} onChangeText={setQuery} autoFocus />
            ) : null}
            <FlatList
              data={filtered}
              keyExtractor={(item, index) => `${String(item.value)}-${index}`}
              ListEmptyComponent={<Text style={styles.empty}>No options.</Text>}
              renderItem={({ item }) => {
                const isSelected = selected && String(item.value) === String(selected.value);
                return (
                  <Pressable
                    accessibilityRole="menuitem"
                    accessibilityLabel={item.label}
                    aria-selected={Boolean(isSelected)}
                    onPress={() => choose(item)}
                    style={({ pressed }) => [styles.option, (pressed || isSelected) && styles.optionActive]}
                  >
                    <Text style={[styles.optionText, isSelected && styles.optionTextActive]}>{item.label}</Text>
                    {isSelected ? <Text style={styles.check}>✓</Text> : null}
                  </Pressable>
                );
              }}
            />
            {!required && selected ? (
              <Pressable onPress={() => choose(null)} style={styles.clear}>
                <Text style={styles.clearText}>Clear selection</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      </Overlay>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  chevron: { color: theme.colors.muted, fontSize: fs(14), marginLeft: theme.spacing.sm },
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 37, 71, 0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: theme.colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: theme.spacing.md, maxHeight: '70%' },
  sheetTitle: { fontSize: fs(16), fontWeight: '600', color: theme.colors.heading, marginBottom: theme.spacing.sm },
  search: { marginBottom: theme.spacing.sm },
  option: {
    ...componentLayout.touchRow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: 6,
  },
  optionActive: { backgroundColor: theme.colors.primarySoft },
  optionText: { fontSize: fs(15), color: theme.colors.text },
  optionTextActive: { color: theme.colors.primary, fontWeight: '600' },
  check: { color: theme.colors.primary, fontWeight: '700' },
  empty: { padding: theme.spacing.md, color: theme.colors.muted, textAlign: 'center' },
  clear: { ...componentLayout.action, paddingVertical: 12, alignItems: 'center' },
  clearText: { color: theme.colors.danger, fontWeight: '600' },
});
