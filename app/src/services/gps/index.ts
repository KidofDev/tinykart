/**
 * Public entry of the GPS layer: providers, hub, quality thresholds and the app-wide hub.
 * Importing this module also registers the background location task (must happen in the
 * global scope at bundle start: import it from the root layout as well).
 */
import './backgroundTask';

import i18n from '../../i18n';

import type { GpsProvider } from '../contracts';
import { getKartBoxClient } from '../ble';
import { createExpoLocationApi } from './expoLocationApi';
import { createKartBoxGpsProvider } from './KartBoxGpsProvider';
import { createLocationHub, type LocationHubImpl } from './LocationHub';
import { createPhoneGpsProvider } from './PhoneGpsProvider';
import { createReplayGpsProvider } from './ReplayGpsProvider';

export { BACKGROUND_LOCATION_TASK } from './backgroundTask';
export {
  BACKGROUND_UNAVAILABLE,
  createKartBoxGpsProvider,
  type KartBoxFrameSource,
} from './KartBoxGpsProvider';
export { createLocationHub, type HubSnapshot, type LocationHubImpl } from './LocationHub';
export { createPhoneGpsProvider, toPhoneFix, type LocationApi } from './PhoneGpsProvider';
export { createReplayGpsProvider, type ReplayGpsProvider } from './ReplayGpsProvider';
export { QUALITY_THRESHOLDS, signalQuality } from './quality';

let hub: LocationHubImpl | null = null;

/** App-wide LocationHub: KartBox (with phone fallback), phone, replay. */
export function getLocationHub(): LocationHubImpl {
  if (!hub) {
    const api = createExpoLocationApi({
      notification: () => ({
        title: i18n.t('kartbox:gps.notificationTitle'),
        body: i18n.t('kartbox:gps.notificationBody'),
      }),
    });
    const phone = createPhoneGpsProvider({ api });
    let kartbox: GpsProvider | null = null;
    hub = createLocationHub({
      kartbox: () =>
        (kartbox ??= createKartBoxGpsProvider(getKartBoxClient(), {
          keepAlive: () => api.keepAlive?.() ?? Promise.resolve(null),
        })),
      phone,
      replay: (src) => createReplayGpsProvider(src),
    });
  }
  return hub;
}

/** Tests: replace the singleton (pass null to reset). */
export function setLocationHub(h: LocationHubImpl | null): void {
  hub = h;
}
