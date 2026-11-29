/**
 * Public entry of the BLE layer. UI code imports from here (or from ./hooks), never from
 * react-native-ble-plx.
 */
import { blePlxAdapter } from './blePlxAdapter';
import { createKartBoxClient, type KartBoxClientImpl } from './KartBoxClient';
import { sqliteKvStore } from './kvStore';

export type { BleAdapter, BluetoothState, KeyValueStore } from './adapter';
export { memoryStore } from './adapter';
export {
  createKartBoxClient,
  KartBoxClientImpl,
  PAIRED_ID_KEY,
  PAIRED_NAME_KEY,
  REQUESTED_MTU,
  type KartBoxClientOptions,
  type KartBoxErrorCode,
  type KartBoxSnapshot,
  type KartBoxState,
} from './KartBoxClient';
export { firmwareUpdateInfo, isFirmwareOutdated, LATEST_FIRMWARE } from './firmware';

let client: KartBoxClientImpl | null = null;

/** App-wide KartBox client (lazy: no Bluetooth prompt before the first use). */
export function getKartBoxClient(): KartBoxClientImpl {
  if (!client) client = createKartBoxClient({ adapter: blePlxAdapter, store: sqliteKvStore });
  return client;
}

/** Tests / storybook: replace the singleton (pass null to reset). */
export function setKartBoxClient(c: KartBoxClientImpl | null): void {
  client = c;
}
