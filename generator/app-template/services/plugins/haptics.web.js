/** Vibration in the Studio (Preview): phones' browsers vibrate; desktops ignore it. */
export async function vibrate() {
  if (navigator.vibrate) navigator.vibrate(40);
  return { ok: true };
}
