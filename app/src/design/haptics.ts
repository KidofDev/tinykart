import * as Haptics from 'expo-haptics';

/** Semantic haptic events. Keep them rare: only on events the driver must feel. */
export type HapticKind =
  'tap' | 'select' | 'toggle' | 'success' | 'warning' | 'error' | 'lap' | 'bestLap' | 'sector';

/** Fire-and-forget haptic feedback; never throws (web / devices without a motor). */
export function haptic(kind: HapticKind): void {
  try {
    Promise.resolve(fire(kind)).catch(() => {});
  } catch {
    // no haptics on this platform
  }
}

function fire(kind: HapticKind): Promise<void> {
  let p: Promise<void>;
  switch (kind) {
    case 'tap':
      p = Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      break;
    case 'select':
    case 'toggle':
      p = Haptics.selectionAsync();
      break;
    case 'sector':
      p = Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      break;
    case 'lap':
      p = Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      break;
    case 'success':
    case 'bestLap':
      p = Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      break;
    case 'warning':
      p = Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      break;
    case 'error':
      p = Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      break;
  }
  return p;
}
