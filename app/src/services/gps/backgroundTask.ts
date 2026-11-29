/**
 * Background location task. `TaskManager.defineTask` must run in the global scope of the
 * bundle (Expo docs, SDK 58), so this module defines it at import time and must be imported
 * from the root layout (`import '@/services/gps/backgroundTask'`) — it is also imported by
 * ./index.ts as a safety net.
 * The task only forwards locations to the running PhoneGpsProvider; with
 * `killServiceOnDestroy: true` nothing runs once the app is killed.
 */
import * as TaskManager from 'expo-task-manager';
import type { LocationObject } from 'expo-location';

export const BACKGROUND_LOCATION_TASK = 'chrono-karting.session-location';

type Listener = (locations: LocationObject[]) => void;
let listener: Listener | null = null;

export function setBackgroundLocationListener(l: Listener | null): void {
  listener = l;
}

if (!TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
  TaskManager.defineTask<{ locations?: LocationObject[] }>(
    BACKGROUND_LOCATION_TASK,
    async ({ data, error }) => {
      if (error || !data?.locations?.length) return;
      listener?.(data.locations);
    },
  );
}
