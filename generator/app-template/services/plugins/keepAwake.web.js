/** Keep Screen On in the Studio (Preview): the browser wake lock when available; brightness is phone only. */
let lock = null;
export async function on() {
  try {
    lock = await navigator.wakeLock?.request('screen');
  } catch {
    lock = null;
  }
  return { ok: true };
}
export async function off() {
  try {
    await lock?.release();
  } catch {
    /* already released */
  }
  lock = null;
  return { ok: true };
}
export const brightnessMax = async () => ({ ok: true, simulated: true });
export const brightnessRestore = async () => ({ ok: true, simulated: true });
