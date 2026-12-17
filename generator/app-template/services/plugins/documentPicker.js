/**
 * Document Picker plugin (expo-document-picker): Choose document. Returns null when the user cancels.
 */
import * as DocumentPicker from 'expo-document-picker';

const TYPES = {
  pdf: ['application/pdf'],
  images: ['image/*'],
  office: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ],
  any: ['*/*'],
};

export async function pickDocument(inputs = {}) {
  const multiple = inputs.multiple === true;
  const result = await DocumentPicker.getDocumentAsync({ type: TYPES[inputs.types] || TYPES.pdf, multiple, copyToCacheDirectory: true, base64: inputs.includeBase64 === true });
  if (!result || result.canceled || !result.assets || !result.assets.length) return null;
  const maxMb = Math.max(1, Math.min(20, Number(inputs.maxSizeMb) || 5));
  const limit = multiple ? Math.max(1, Math.min(20, Number(inputs.selectionLimit) || 5)) : 1;
  if (result.assets.length > limit) throw new Error(`Choose at most ${limit} files.`);
  const files = result.assets.map((a) => {
    if (a.size && a.size > maxMb * 1024 * 1024) throw new Error(`${a.name} is larger than ${maxMb} MB.`);
    const base64 = inputs.includeBase64 === true ? String(a.base64 || '').replace(/^data:[^,]*,/, '') || null : null;
    return { uri: a.uri, fileName: a.name, mimeType: a.mimeType || 'application/octet-stream', size: a.size ?? null, base64 };
  });
  return multiple ? { ...files[0], files } : files[0];
}
