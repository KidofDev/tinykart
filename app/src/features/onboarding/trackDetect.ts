/**
 * Step 6 helper: where is the pilot? Uses the current position ONLY if location was already
 * granted (never prompts here), then `detectTrack` on the local library.
 */
import * as Location from 'expo-location';

import { detectTrack, type Track } from '@chrono/timing-core';

export const LOCATE_TIMEOUT_MS = 8000;
/** a cached position this recent is good enough to find a track (1.5 km radius) */
const MAX_AGE_MS = 10 * 60 * 1000;

export type NearbyResult =
  | { status: 'noPermission' }
  | { status: 'noFix' }
  | { status: 'found'; track: Track }
  | { status: 'none' };

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const id = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      () => {
        clearTimeout(id);
        resolve(null);
      },
    );
  });
}

export async function locateNearbyTrack(tracks: readonly Track[]): Promise<NearbyResult> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return { status: 'noPermission' };
  } catch {
    return { status: 'noPermission' };
  }
  let pos = await withTimeout(Location.getLastKnownPositionAsync({ maxAge: MAX_AGE_MS }), 2000);
  pos ??= await withTimeout(
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
    LOCATE_TIMEOUT_MS,
  );
  if (!pos) return { status: 'noFix' };
  const track = detectTrack({ lat: pos.coords.latitude, lon: pos.coords.longitude }, tracks);
  return track ? { status: 'found', track } : { status: 'none' };
}

/** Case- and accent-insensitive filter of the library. */
export function filterTracks(tracks: readonly Track[], query: string): Track[] {
  const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const q = norm(query);
  const sorted = [...tracks].sort((a, b) => a.name.localeCompare(b.name));
  return q ? sorted.filter((tr) => norm(tr.name).includes(q)) : sorted;
}
