/**
 * Thin BLE abstraction. The ONLY implementation touching react-native-ble-plx is
 * `blePlxAdapter.ts`; everything else (client, providers, tests) depends on this interface,
 * so it can be exercised with `testing/fakeBle.ts`.
 * Values are raw bytes here: base64 conversion is the adapter's job.
 */
import type { Unsubscribe } from '../contracts';

export type BluetoothState = 'on' | 'off' | 'unauthorized' | 'unsupported' | 'unknown';

export interface AdvertisedDevice {
  id: string;
  name: string | null;
  rssi: number | null;
}

export interface BleAdapter {
  /** Runtime permissions (Android 12+: BLUETOOTH_SCAN / CONNECT; older: fine location). */
  requestPermissions(): Promise<boolean>;
  /** Same permissions, checked only: never shows a system prompt. */
  hasPermissions(): Promise<boolean>;
  state(): Promise<BluetoothState>;
  onStateChange(cb: (s: BluetoothState) => void): Unsubscribe;
  /** Scans for devices advertising one of `serviceUuids`. Errors end the scan. */
  startScan(
    serviceUuids: string[],
    onDevice: (d: AdvertisedDevice) => void,
    onError: (e: Error) => void,
  ): void;
  stopScan(): void;
  connect(id: string, opts: { mtu: number; timeoutMs: number }): Promise<{ name: string | null }>;
  disconnect(id: string): Promise<void>;
  /** Android: CONNECTION_PRIORITY_HIGH (7.5–15 ms interval). No-op elsewhere. */
  requestHighPriority(id: string): Promise<void>;
  /** Discovers everything and returns the characteristic UUIDs (lower case) of `serviceUuid`. */
  discover(id: string, serviceUuid: string): Promise<string[]>;
  read(id: string, serviceUuid: string, charUuid: string): Promise<Uint8Array>;
  write(
    id: string,
    serviceUuid: string,
    charUuid: string,
    data: Uint8Array,
    withResponse: boolean,
  ): Promise<void>;
  monitor(
    id: string,
    serviceUuid: string,
    charUuid: string,
    onValue: (data: Uint8Array) => void,
    onError: (e: Error) => void,
  ): Unsubscribe;
  /** Fires once when the link drops (error = null when we asked for it). */
  onDisconnected(id: string, cb: (error: Error | null) => void): Unsubscribe;
}

/** Tiny async key/value store (paired box id). Default: expo-sqlite kv-store. */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export function memoryStore(init: Record<string, string> = {}): KeyValueStore {
  const m = new Map(Object.entries(init));
  return {
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => {
      m.set(k, v);
    },
    remove: async (k) => {
      m.delete(k);
    },
  };
}
