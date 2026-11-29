/**
 * System permission requests, always shown AFTER an explanation screen (Apple / Google rules).
 * Background location is requested only when the user turns on "keep timing with the screen off".
 */
import * as Location from 'expo-location';

export type PermissionOutcome = 'granted' | 'denied' | 'blocked';

function outcome(r: Location.LocationPermissionResponse): PermissionOutcome {
  if (r.granted) return 'granted';
  return r.canAskAgain ? 'denied' : 'blocked';
}

export async function requestForegroundLocation(): Promise<PermissionOutcome> {
  try {
    const cur = await Location.getForegroundPermissionsAsync();
    if (cur.granted) return 'granted';
    return outcome(await Location.requestForegroundPermissionsAsync());
  } catch {
    return 'denied';
  }
}

export async function requestBackgroundLocation(): Promise<PermissionOutcome> {
  const fg = await requestForegroundLocation();
  if (fg !== 'granted') return fg;
  try {
    const cur = await Location.getBackgroundPermissionsAsync();
    if (cur.granted) return 'granted';
    return outcome(await Location.requestBackgroundPermissionsAsync());
  } catch {
    return 'denied';
  }
}
