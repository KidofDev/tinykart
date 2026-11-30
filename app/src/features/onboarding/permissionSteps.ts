/**
 * Permissions step: the explanation screens shown one after the other, each BEFORE its system
 * prompt. Notifications only exist as a runtime permission on Android 13+ (API 33), where the
 * "timing in progress" notification of the foreground service needs it.
 */
import { PermissionsAndroid, Platform } from 'react-native';

import type { PermissionOutcome } from '@/features/permissions/permissions';

export type PermissionSub = 'location' | 'bluetooth' | 'notifications' | 'screenOff' | 'background';

export function androidApiLevel(): number {
  if (Platform.OS !== 'android') return 0;
  const v = Platform.Version;
  return typeof v === 'number' ? v : parseInt(String(v), 10) || 0;
}

export function needsNotificationPermission(os = Platform.OS, api = androidApiLevel()): boolean {
  return os === 'android' && api >= 33;
}

/** Ordered explanation screens. `background` is reached only from `screenOff` (opt-in). */
export function permissionQueue(opts: {
  source: 'kartbox' | 'phone' | undefined;
  notifications: boolean;
}): PermissionSub[] {
  const q: PermissionSub[] = ['location'];
  if (opts.source === 'kartbox') q.push('bluetooth');
  if (opts.notifications) q.push('notifications');
  q.push('screenOff');
  return q;
}

export async function requestNotifications(): Promise<PermissionOutcome> {
  if (!needsNotificationPermission()) return 'granted';
  try {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    if (r === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
    return r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'denied';
  } catch {
    return 'denied';
  }
}
