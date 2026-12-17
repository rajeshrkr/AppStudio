import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme, fs } from '../theme/theme';
import { splitStyle } from '../services/runtime';
import FieldFrame from './FieldFrame';
import { Glyph } from './Icon';

const sizeText = (bytes) => {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/**
 * What a File Upload looks like (FR-CMP-019): a pick button and the list of files with their upload state.
 * FileUpload.jsx (Android pickers) and FileUpload.web.jsx (browser file input) share it.
 */
export default function FileUploadView({ testID, label, value, maxFiles = 1, required, helpText, error, editable, style, onPick, onRemove, pickLabel }) {
  const { container, text } = splitStyle(style);
  const files = Array.isArray(value) ? value : [];
  const full = files.filter((f) => f.status !== 'error').length >= maxFiles && maxFiles > 1;
  return (
    <FieldFrame label={label} required={required} helpText={helpText} error={error} textStyle={text}>
      <View style={[styles.box, error && styles.invalid, container]}>
        {files.map((f, i) => (
          <View key={`${f.name}-${i}`} style={styles.file} testID={testID ? `${testID}-file-${i}` : undefined}>
            <Glyph
              name={f.status === 'error' ? 'exclamation-circle' : f.status === 'done' ? 'check-circle' : 'file-earmark'}
              size={16}
              color={f.status === 'error' ? theme.colors.danger : f.status === 'done' ? '#1f8a4c' : theme.colors.muted}
            />
            <View style={styles.fileText}>
              <Text style={styles.fileName} numberOfLines={1}>
                {f.name}
              </Text>
              <Text style={[styles.fileMeta, f.status === 'error' && { color: theme.colors.danger }]} numberOfLines={1}>
                {f.status === 'uploading' ? 'Uploading…' : f.status === 'error' ? f.error || 'Upload failed' : `Uploaded · ${sizeText(f.size)}`}
              </Text>
            </View>
            {f.status === 'uploading' ? <ActivityIndicator size="small" color={theme.colors.primary} /> : null}
            {editable && f.status !== 'uploading' ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`} hitSlop={8} onPress={() => onRemove(i)} style={styles.remove}>
                <Glyph name="x-lg" size={14} color={theme.colors.muted} />
              </Pressable>
            ) : null}
          </View>
        ))}
        {!full ? (
          <Pressable
            testID={testID}
            accessibilityRole="button"
            accessibilityLabel={label ? `Choose file for ${label}` : 'Choose file'}
            disabled={!editable}
            onPress={onPick}
            style={({ pressed }) => [styles.pick, pressed && styles.pressed, !editable && styles.disabled]}
          >
            <Glyph name="cloud-arrow-up" size={18} color={theme.colors.primary} />
            <Text style={styles.pickText}>{pickLabel || (files.length && maxFiles === 1 ? 'Replace file' : 'Choose file')}</Text>
          </Pressable>
        ) : null}
      </View>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: theme.colors.border,
    borderRadius: theme.radius,
    padding: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
  },
  invalid: { borderColor: theme.colors.danger },
  file: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 4, gap: 8 },
  fileText: { flex: 1, minWidth: 0 },
  fileName: { fontSize: fs(14), color: theme.colors.text, fontWeight: '500' },
  fileMeta: { fontSize: fs(12), color: theme.colors.muted },
  remove: { padding: 4 },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 40,
    borderRadius: theme.radius,
    backgroundColor: theme.colors.primarySoft,
  },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
  pickText: { color: theme.colors.primary, fontWeight: '600', fontSize: fs(14) },
});
