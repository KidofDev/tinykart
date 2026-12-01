// GÉNÉRÉ par supabase/functions/_shared/sync-vendor.mjs depuis packages/timing-core/src — ne pas modifier.
/**
 * u-blox iTOW (ms of GPS week, 0..604 799 999) → monotonic session clock.
 * The first iTOW seen maps to 0. Lap times are thus pure GPS-clock differences:
 * BLE latency and phone clock jitter never enter the measurement.
 */
export interface ItowClock {
  toSession(iTOW: number): number;
  reset(): void;
}

export const GPS_WEEK_MS = 604_800_000;
const HALF_WEEK_MS = GPS_WEEK_MS / 2;

export function createItowClock(): ItowClock {
  let first: number | null = null;
  let last: number | null = null;
  let weekOffset = 0;
  return {
    toSession(iTOW: number): number {
      if (first == null || last == null) {
        first = iTOW;
        last = iTOW;
        return 0;
      }
      if (iTOW < last - HALF_WEEK_MS) {
        // wrapped past the end of the GPS week
        weekOffset += GPS_WEEK_MS;
        last = iTOW;
      } else if (iTOW > last + HALF_WEEK_MS) {
        // late sample from the previous week, received after the rollover
        return iTOW + weekOffset - GPS_WEEK_MS - first;
      } else if (iTOW > last) {
        last = iTOW;
      }
      return iTOW + weekOffset - first;
    },
    reset(): void {
      first = null;
      last = null;
      weekOffset = 0;
    },
  };
}
