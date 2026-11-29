/**
 * React hooks over the LocationHub. `useGpsStatus()` drives the GPS badge (source, Hz,
 * accuracy, quality, fallback); texts: `t('kartbox:gps.quality.' + status.quality)`,
 * `t('kartbox:gps.source.' + status.kind)`.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { GpsFix } from '@chrono/timing-core';

import { getLocationHub } from './index';
import type { HubSnapshot, LocationHubImpl } from './LocationHub';

export function useGpsStatus(hub: LocationHubImpl = getLocationHub()): HubSnapshot {
  return useSyncExternalStore(hub.subscribe, hub.getSnapshot, hub.getSnapshot);
}

/**
 * Calls `cb` for every fix (session clock) without re-rendering: the timing engine and the
 * live map consume fixes at up to 25 Hz, far too often for React state.
 */
export function useGpsFixes(
  cb: (fix: GpsFix) => void,
  hub: LocationHubImpl = getLocationHub(),
): void {
  const ref = useRef(cb);
  useEffect(() => {
    ref.current = cb;
  }, [cb]);
  useEffect(() => hub.onFix((f) => ref.current(f)), [hub]);
}
