/**
 * LocationApi implementation over expo-location 58 (API checked against the installed
 * 58.0.23 type definitions). The only file of the GPS layer importing expo-location's
 * runtime (backgroundTask.ts only imports its types).
 *
 * Foreground: watchPositionAsync, BestForNavigation, timeInterval 0 (as fast as the chip
 * reports, typically 1 Hz, some phones 5–10 Hz), distanceInterval 0.
 * Background — only when the session was started with `background: true` (user setting) and
 * the background permission is already granted: one task (./backgroundLocation.ts) with an
 * Android foreground service killed with the app.
 *  - 'tracking' profile (phone GPS): full accuracy, iOS AutomotiveNavigation without pauses;
 *  - 'keepAlive' profile (KartBox source, Android only): lowest accuracy, one update per
 *    minute, just to carry the foreground service that keeps BLE alive screen-locked.
 */
import { Platform } from 'react-native';
import * as Location from 'expo-location';

import type { Unsubscribe } from '../contracts';
import {
  createBackgroundLocationController,
  type BackgroundLocationController,
  type BackgroundProfile,
} from './backgroundLocation';
import { BACKGROUND_LOCATION_TASK, setBackgroundLocationListener } from './backgroundTask';
import type { LocationApi, PhoneLocation } from './PhoneGpsProvider';

export interface ExpoLocationApiOptions {
  /** Texts of the Android foreground-service notification (already translated). */
  notification: () => { title: string; body: string };
}

const toPhoneLocation = (l: Location.LocationObject): PhoneLocation => ({
  timestamp: l.timestamp,
  latitude: l.coords.latitude,
  longitude: l.coords.longitude,
  altitude: l.coords.altitude,
  accuracy: l.coords.accuracy,
  heading: l.coords.heading,
  speed: l.coords.speed,
});

/** built lazily: module-level enum access breaks when expo-location is mocked in tests */
const watchOptions = (): Location.LocationOptions => ({
  accuracy: Location.Accuracy.BestForNavigation,
  timeInterval: 0,
  distanceInterval: 0,
  mayShowUserSettingsDialog: true,
});

function taskOptions(
  profile: BackgroundProfile,
  notification: { title: string; body: string },
): Location.LocationTaskOptions {
  const foregroundService = {
    notificationTitle: notification.title,
    notificationBody: notification.body,
    killServiceOnDestroy: true,
  };
  if (profile === 'keepAlive') {
    return {
      accuracy: Location.Accuracy.Lowest,
      timeInterval: 60_000,
      distanceInterval: 0,
      mayShowUserSettingsDialog: false,
      deferredUpdatesInterval: 60_000,
      foregroundService,
    };
  }
  return {
    ...watchOptions(),
    activityType: Location.ActivityType.AutomotiveNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    deferredUpdatesInterval: 0,
    deferredUpdatesDistance: 0,
    foregroundService,
  };
}

export function createExpoLocationApi(opts: ExpoLocationApiOptions): LocationApi {
  const background: BackgroundLocationController = createBackgroundLocationController({
    async start(profile) {
      await Location.startLocationUpdatesAsync(
        BACKGROUND_LOCATION_TASK,
        taskOptions(profile, opts.notification()),
      );
    },
    async stop() {
      if (await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)) {
        await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
      }
    },
    setListener(l) {
      setBackgroundLocationListener(l ? (locs) => l(locs.map(toPhoneLocation)) : null);
    },
  });

  const hasBackground = async () => {
    try {
      if (!(await Location.isBackgroundLocationAvailableAsync())) return false;
      return (await Location.getBackgroundPermissionsAsync()).granted;
    } catch {
      return false;
    }
  };

  return {
    async requestForeground() {
      const cur = await Location.getForegroundPermissionsAsync();
      if (cur.granted) return true;
      if (!cur.canAskAgain) return false;
      return (await Location.requestForegroundPermissionsAsync()).granted;
    },

    hasBackground,

    async watch(cb, onError) {
      const sub = await Location.watchPositionAsync(
        watchOptions(),
        (l) => cb(toPhoneLocation(l)),
        (reason) => onError(reason),
      );
      return () => sub.remove();
    },

    /** Rejects (listener removed) when the OS refuses the task / foreground service. */
    startBackground(cb): Promise<Unsubscribe> {
      return background.acquireTracking(cb);
    },

    async keepAlive(): Promise<Unsubscribe | null> {
      // iOS: the `bluetooth-central` background mode delivers BLE notifications already
      if (Platform.OS !== 'android') return () => undefined;
      if (!(await hasBackground())) return null;
      return background.acquireKeepAlive();
    },
  };
}
