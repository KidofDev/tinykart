/**
 * Access to the cloud features (pseudonym, leaderboards, friends, stand). `getCloudApi()` is null
 * when the build has no backend: screens then render nothing, the app stays fully offline.
 */
import { getSupabaseClient } from '@/services/auth/client';

import { createCloudApi, type CloudApi } from './api';

export * from './api';

let current: CloudApi | null | undefined;

export function getCloudApi(): CloudApi | null {
  if (current !== undefined) return current;
  const client = getSupabaseClient();
  current = client ? createCloudApi(client) : null;
  return current;
}

/** Tests: inject a fake (undefined resets to the default on next get). */
export function setCloudApi(api: CloudApi | null | undefined): void {
  current = api;
}
