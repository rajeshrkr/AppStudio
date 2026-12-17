/**
 * Speak Text plugin (expo-speech).
 */
import * as Speech from 'expo-speech';

const RATES = { slow: 0.75, normal: 1, fast: 1.25 };

export async function speak(inputs = {}) {
  const text = String(inputs.text ?? '').trim();
  if (!text) return { ok: true };
  const options = { language: inputs.language || 'en-IN', rate: RATES[inputs.rate] || 1 };
  if (inputs.wait !== true) {
    Speech.speak(text, options);
    return { ok: true };
  }
  await new Promise((resolve, reject) => Speech.speak(text, { ...options, onDone: resolve, onStopped: resolve, onError: reject }));
  return { ok: true };
}

export async function stop() {
  await Speech.stop();
  return { ok: true };
}
