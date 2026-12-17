/**
 * Keep Screen On plugin (expo-keep-awake, expo-brightness: this app's window only).
 */
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Brightness from 'expo-brightness';

const TAG = 'mobilecode';

export async function on() {
  await activateKeepAwakeAsync(TAG);
  return { ok: true };
}

export async function off() {
  await deactivateKeepAwake(TAG);
  return { ok: true };
}

export async function brightnessMax() {
  await Brightness.setBrightnessAsync(1);
  return { ok: true };
}

export async function brightnessRestore() {
  await Brightness.restoreSystemBrightnessAsync();
  return { ok: true };
}
