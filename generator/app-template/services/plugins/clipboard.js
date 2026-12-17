/**
 * Clipboard plugin (expo-clipboard).
 */
import * as Clipboard from 'expo-clipboard';

export async function copy(inputs = {}) {
  await Clipboard.setStringAsync(String(inputs.text ?? ''));
  return { ok: true };
}

export async function paste() {
  return { text: (await Clipboard.getStringAsync()) || '' };
}
