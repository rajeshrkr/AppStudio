import { StyleSheet, Text, View } from 'react-native';
import FieldFrame, { fieldStyles } from '@app-template/components/FieldFrame';
import { splitStyle } from '@app-template/services/runtime';

const GLYPH = { DatePicker: '📅', FileUpload: '📎', Map: '🗺️' };

/**
 * Canvas preview for components that are designable but not yet generated (Map: Phase 5,
 * react-native-maps under OD-05). Built from the same FieldFrame as real inputs so layout is faithful.
 */
export default function PendingPreview({ node }) {
  const p = node.props || {};
  const { container, text } = splitStyle(node.style);
  if (node.type === 'Map') {
    return (
      <View style={[styles.map, container]}>
        <Text style={styles.mapGlyph}>{GLYPH.Map}</Text>
        <Text style={styles.note}>Map ({p.initialRegion ? `${p.initialRegion.latitude}, ${p.initialRegion.longitude}` : 'no region'})</Text>
      </View>
    );
  }
  const placeholder = node.type === 'DatePicker' ? p.displayFormat || 'dd-MMM-yyyy' : `Choose file${p.maxFiles > 1 ? 's' : ''}…`;
  return (
    <FieldFrame label={p.label} required={p.required} helpText={p.helpText} textStyle={text}>
      <View style={[fieldStyles.control, styles.row, container]}>
        <Text style={[fieldStyles.controlText, fieldStyles.placeholder, text]}>{placeholder}</Text>
        <Text>{GLYPH[node.type]}</Text>
      </View>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  map: {
    height: 180,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dbe4f0',
    backgroundColor: '#e8f0e4',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  mapGlyph: { fontSize: 36 },
  note: { color: '#5f6f86', fontSize: 12, marginTop: 6 },
});
