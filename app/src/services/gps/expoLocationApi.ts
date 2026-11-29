/**
 * LocationApi implementation over expo-location 58 (API checked against the installed
 * 58.0.23 type definitions). The only file of the GPS layer importing expo-location's
 * runtime (backgroundTask.ts only imports its types).
 *
 * Foreground: watchPositionAsync, BestForNavigation, timeInterval 0 (as fast as the chip
 * reports, typically 1 Hz, some phones 5–10 Hz), distanceInterval 0.
 * Background (session in progress, background permission already granted): a task with an
 * Android foreground service killed with the app, iOS AutomotiveNavigation without pauses.
 */
import * as Location from 'expo-location';

import type { Unsubscribe } from '../contracts';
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

export function createExpoLocationApi(opts: ExpoLocationApiOptions): LocationApi {
  return {
    async requestForeground() {
      const cur = await Location.getForegroundPermissionsAsync();
      if (cur.granted) return true;
      if (!cur.canAskAgain) return false;
      return (await Location.requestForegroundPermissionsAsync()).granted;
    },

    async hasBackground() {
      try {
        if (!(await Location.isBackgroundLocationAvailableAsync())) return false;
        return (await Location.getBackgroundPermissionsAsync()).granted;
      } catch {
        return false;
      }
    },

    async watch(cb, onError) {
      const sub = await Location.watchPositionAsync(
        watchOptions(),
        (l) => cb(toPhoneLocation(l)),
        (reason) => onError(reason),
      );
      return () => sub.remove();
    },

    async startBackground(cb): Promise<Unsubscribe> {
      setBackgroundLocationListener((locs) => {
        for (const l of locs) cb(toPhoneLocation(l));
      });
      const { title, body } = opts.notification();
      await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
        ...watchOptions(),
        activityType: Location.ActivityType.AutomotiveNavigation,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        deferredUpdatesInterval: 0,
        deferredUpdatesDistance: 0,
        foregroundService: {
          notificationTitle: title,
          notificationBody: body,
          killServiceOnDestroy: true,
        },
      });
      return () => {
        setBackgroundLocationListener(null);
        Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)
          .then((started) =>
            started ? Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK) : undefined,
          )
          .catch(() => undefined);
      };
    },
  };
}
