/**
 * The single file that imports react-native-ble-plx (3.x). Needs a development build:
 * the native module is not in Expo Go. Config plugin block: see ./README.md.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, ConnectionPriority, State, type Subscription } from 'react-native-ble-plx';
import { fromBase64, toBase64 } from '@chrono/kartbox-protocol';

import type { AdvertisedDevice, BleAdapter, BluetoothState } from './adapter';

let manager: BleManager | null = null;
/** Lazily created: instantiating BleManager triggers the iOS Bluetooth prompt. */
function ble(): BleManager {
  if (!manager) manager = new BleManager();
  return manager;
}

const mapState = (s: State): BluetoothState => {
  switch (s) {
    case State.PoweredOn:
      return 'on';
    case State.PoweredOff:
    case State.Resetting:
      return 'off';
    case State.Unauthorized:
      return 'unauthorized';
    case State.Unsupported:
      return 'unsupported';
    default:
      return 'unknown';
  }
};

const asError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));
const lower = (u: string) => u.toLowerCase();

async function requestAndroidPermissions(): Promise<boolean> {
  const api =
    typeof Platform.Version === 'number' ? Platform.Version : parseInt(Platform.Version, 10);
  if (api >= 31) {
    const res = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    ]);
    return Object.values(res).every((r) => r === PermissionsAndroid.RESULTS.GRANTED);
  }
  // Android ≤ 11: BLE scanning requires location permission.
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

async function checkAndroidPermissions(): Promise<boolean> {
  const api =
    typeof Platform.Version === 'number' ? Platform.Version : parseInt(Platform.Version, 10);
  const perms =
    api >= 31
      ? [
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        ]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const res = await Promise.all(perms.map((p) => PermissionsAndroid.check(p)));
  return res.every(Boolean);
}

export const blePlxAdapter: BleAdapter = {
  async requestPermissions() {
    if (Platform.OS === 'android') return requestAndroidPermissions();
    // iOS: the system prompt appears when BleManager is created; state() tells the outcome.
    const s = await ble().state();
    return s !== State.Unauthorized;
  },

  async hasPermissions() {
    if (Platform.OS === 'android') return checkAndroidPermissions();
    // iOS: the system shows its Bluetooth prompt only once (first BleManager); after that
    // creating the manager never prompts, and state() reports 'unauthorized' when revoked.
    const s = await ble().state();
    return s !== State.Unauthorized;
  },

  async state() {
    return mapState(await ble().state());
  },

  onStateChange(cb) {
    const sub = ble().onStateChange((s) => cb(mapState(s)), true);
    return () => sub.remove();
  },

  startScan(serviceUuids, onDevice, onError) {
    ble()
      .startDeviceScan(serviceUuids, { allowDuplicates: false }, (error, device) => {
        if (error) {
          onError(asError(error));
          return;
        }
        if (!device) return;
        const d: AdvertisedDevice = {
          id: device.id,
          name: device.name ?? device.localName ?? null,
          rssi: device.rssi ?? null,
        };
        onDevice(d);
      })
      .catch((e: unknown) => onError(asError(e)));
  },

  stopScan() {
    ble()
      .stopDeviceScan()
      .catch(() => undefined);
  },

  async connect(id, { mtu, timeoutMs }) {
    const device = await ble().connectToDevice(id, { requestMTU: mtu, timeout: timeoutMs });
    return { name: device.name ?? device.localName ?? null };
  },

  async disconnect(id) {
    try {
      await ble().cancelDeviceConnection(id);
    } catch {
      // already disconnected
    }
  },

  async requestHighPriority(id) {
    if (Platform.OS !== 'android') return;
    try {
      await ble().requestConnectionPriorityForDevice(id, ConnectionPriority.High);
    } catch {
      // best effort: the box also asks for 7.5 ms itself
    }
  },

  async discover(id, serviceUuid) {
    await ble().discoverAllServicesAndCharacteristicsForDevice(id);
    try {
      const chars = await ble().characteristicsForDevice(id, serviceUuid);
      return chars.map((c) => lower(c.uuid));
    } catch {
      return [];
    }
  },

  async read(id, serviceUuid, charUuid) {
    const c = await ble().readCharacteristicForDevice(id, serviceUuid, charUuid);
    return c.value ? fromBase64(c.value) : new Uint8Array(0);
  },

  async write(id, serviceUuid, charUuid, data, withResponse) {
    const b64 = toBase64(data);
    if (withResponse)
      await ble().writeCharacteristicWithResponseForDevice(id, serviceUuid, charUuid, b64);
    else await ble().writeCharacteristicWithoutResponseForDevice(id, serviceUuid, charUuid, b64);
  },

  monitor(id, serviceUuid, charUuid, onValue, onError) {
    let removed = false;
    const sub: Subscription = ble().monitorCharacteristicForDevice(
      id,
      serviceUuid,
      charUuid,
      (error, c) => {
        if (removed) return;
        if (error) {
          onError(asError(error));
          return;
        }
        if (c?.value) onValue(fromBase64(c.value));
      },
    );
    return () => {
      removed = true;
      sub.remove();
    };
  },

  onDisconnected(id, cb) {
    const sub = ble().onDeviceDisconnected(id, (error) => cb(error ? asError(error) : null));
    return () => sub.remove();
  },
};
