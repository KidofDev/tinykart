import type { GpsSourceStatus } from '@/services/contracts';

/** Text for a GPS status error (null when there is nothing to tell). */
export function statusErrorKey(status: GpsSourceStatus | undefined): string | null {
  if (!status?.error) return null;
  if (status.error === 'backgroundUnavailable') return 'kartbox:gps.backgroundUnavailable';
  if (status.state !== 'error') return null;
  return status.error === 'permissionDenied'
    ? 'kartbox:gps.permissionDenied'
    : 'kartbox:gps.unavailable';
}
