/**
 * Vibration plugin (expo-haptics).
 */
import * as Haptics from 'expo-haptics';

export async function vibrate(inputs = {}) {
  const kind = inputs.kind || 'success';
  if (kind === 'success') await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  else if (kind === 'warning') await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  else if (kind === 'error') await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  else await Haptics.impactAsync(kind === 'heavy' ? Haptics.ImpactFeedbackStyle.Heavy : kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
  return { ok: true };
}
