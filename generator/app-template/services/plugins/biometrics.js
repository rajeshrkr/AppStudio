/**
 * Biometric Check plugin (expo-local-authentication): fingerprint / face, or the phone PIN when allowed.
 */
import * as LocalAuthentication from 'expo-local-authentication';

const CANCELLED = ['user_cancel', 'system_cancel', 'app_cancel'];

export async function status() {
  const [available, enrolled] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()]);
  return { available, enrolled };
}

export async function verify(inputs = {}) {
  const allowPin = inputs.allowPin !== false;
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  if (!enrolled && !allowPin) throw new Error('No fingerprint or face is set up on this phone.');
  const r = await LocalAuthentication.authenticateAsync({
    promptMessage: String(inputs.promptMessage || 'Confirm it is you'),
    cancelLabel: 'Cancel',
    disableDeviceFallback: !allowPin,
  });
  if (r.success) return { ok: true };
  if (CANCELLED.includes(r.error)) return null;
  if (r.error === 'not_enrolled' || r.error === 'passcode_not_set') throw new Error('No fingerprint, face or screen lock is set up on this phone.');
  if (r.error === 'lockout') throw new Error('Too many attempts. Unlock the phone and try again.');
  throw new Error('Not confirmed. Try again.');
}
