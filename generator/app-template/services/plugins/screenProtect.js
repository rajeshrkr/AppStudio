/**
 * Block Screenshots plugin (expo-screen-capture): no screenshots or screen recording while blocked.
 */
import * as ScreenCapture from 'expo-screen-capture';

const KEY = 'mobilecode';

export async function block() {
  await ScreenCapture.preventScreenCaptureAsync(KEY);
  return { ok: true };
}

export async function allow() {
  await ScreenCapture.allowScreenCaptureAsync(KEY);
  return { ok: true };
}
