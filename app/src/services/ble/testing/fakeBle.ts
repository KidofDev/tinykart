/**
 * In-memory BleAdapter for tests: simulates boxes (protocol v0 or v1), notifications, link
 * drops, Bluetooth state and logs writes. No react-native-ble-plx involved.
 */
import {
  KARTBOX_UUIDS,
  decodeCommand,
  encodeImu,
  encodeInfo,
  encodePosition,
  encodeStatus,
  type Command,
  type ImuFrame,
  type InfoFrame,
  type PositionFrame,
  type StatusFrame,
} from '@chrono/kartbox-protocol';

import type { Unsubscribe } from '../../contracts';
import type { AdvertisedDevice, BleAdapter, BluetoothState } from '../adapter';

export interface FakeBox {
  id: string;
  name: string;
  rssi: number;
  /** characteristic uuid → current value (absent = characteristic not exposed) */
  chars: Map<string, Uint8Array>;
  /** connection attempts fail while true */
  unreachable: boolean;
}

export const defaultInfo = (o: Partial<InfoFrame> = {}): InfoFrame => ({
  protocolVersion: 1,
  firmware: { major: 1, minor: 0, patch: 0 },
  hardwareRev: 1,
  features: { imu: true, dfu: true, logging: false },
  gpsRateHz: 25,
  gnssMask: 15,
  imuEnabled: false,
  ...o,
});

export function makeBox(
  id: string,
  version: 0 | 1,
  extra: { name?: string; rssi?: number; info?: Partial<InfoFrame>; status?: StatusFrame } = {},
): FakeBox {
  const chars = new Map<string, Uint8Array>();
  chars.set(KARTBOX_UUIDS.position, new Uint8Array(20));
  chars.set(KARTBOX_UUIDS.command, new Uint8Array(0));
  chars.set(
    KARTBOX_UUIDS.status,
    encodeStatus(extra.status ?? { batteryPct: 80, charging: false, batteryMv: 3950 }),
  );
  if (version === 1) {
    chars.set(KARTBOX_UUIDS.info, encodeInfo(defaultInfo(extra.info)));
    chars.set(KARTBOX_UUIDS.imu, new Uint8Array(16));
  }
  return {
    id,
    name: extra.name ?? `KartBox-${id}`,
    rssi: extra.rssi ?? -60,
    chars,
    unreachable: false,
  };
}

type Monitor = { id: string; char: string; cb: (d: Uint8Array) => void };
type DiscListener = { id: string; cb: (e: Error | null) => void };

export interface FakeBle extends BleAdapter {
  boxes: Map<string, FakeBox>;
  writes: { id: string; char: string; data: number[] }[];
  connectCalls: { id: string; mtu: number }[];
  highPriorityCalls: string[];
  permission: boolean;
  /** number of system permission prompts shown (requestPermissions calls) */
  prompts: number;
  btState: BluetoothState;
  scanning: boolean;
  scanFilter: string[];
  isLinked(id: string): boolean;
  /** decoded commands written to 0003 */
  commands(): (Command | null)[];
  notify(id: string, char: string, data: Uint8Array): void;
  notifyPosition(id: string, f: PositionFrame): void;
  notifyImu(id: string, f: ImuFrame): void;
  notifyStatus(id: string, s: StatusFrame): void;
  /** link loss initiated by the box / radio */
  dropLink(id: string): void;
  setBtState(s: BluetoothState): void;
  /** makes the running scan discover a box */
  advertise(id: string): void;
  failScan(): void;
}

export function createFakeBle(boxes: FakeBox[] = []): FakeBle {
  const linked = new Set<string>();
  let monitors: Monitor[] = [];
  let discListeners: DiscListener[] = [];
  const stateListeners = new Set<(s: BluetoothState) => void>();
  let scanCb: ((d: AdvertisedDevice) => void) | null = null;
  let scanErr: ((e: Error) => void) | null = null;

  const unlink = (id: string, err: Error | null) => {
    if (!linked.has(id)) return;
    linked.delete(id);
    monitors = monitors.filter((m) => m.id !== id);
    const ls = discListeners.filter((l) => l.id === id);
    discListeners = discListeners.filter((l) => l.id !== id);
    for (const l of ls) l.cb(err);
  };

  const fake: FakeBle = {
    boxes: new Map(boxes.map((b) => [b.id, b])),
    writes: [],
    connectCalls: [],
    highPriorityCalls: [],
    permission: true,
    prompts: 0,
    btState: 'on',
    scanning: false,
    scanFilter: [],
    isLinked: (id) => linked.has(id),
    commands: () => fake.writes.map((w) => decodeCommand(new Uint8Array(w.data))),

    async requestPermissions() {
      fake.prompts++;
      return fake.permission;
    },
    async hasPermissions() {
      return fake.permission;
    },
    async state() {
      return fake.btState;
    },
    onStateChange(cb) {
      stateListeners.add(cb);
      return () => {
        stateListeners.delete(cb);
      };
    },
    setBtState(s) {
      fake.btState = s;
      for (const l of [...stateListeners]) l(s);
    },

    startScan(serviceUuids, onDevice, onError) {
      fake.scanning = true;
      fake.scanFilter = serviceUuids;
      scanCb = onDevice;
      scanErr = onError;
    },
    stopScan() {
      fake.scanning = false;
      scanCb = null;
      scanErr = null;
    },
    advertise(id) {
      const b = fake.boxes.get(id);
      if (!b || !scanCb || !fake.scanFilter.includes(KARTBOX_UUIDS.service)) return;
      scanCb({ id: b.id, name: b.name, rssi: b.rssi });
    },
    failScan() {
      scanErr?.(new Error('scan failed'));
    },

    async connect(id, { mtu }) {
      fake.connectCalls.push({ id, mtu });
      const b = fake.boxes.get(id);
      if (!b || b.unreachable) throw new Error('connection failed');
      linked.add(id);
      return { name: b.name };
    },
    async disconnect(id) {
      unlink(id, null);
    },
    async requestHighPriority(id) {
      fake.highPriorityCalls.push(id);
    },
    async discover(id, serviceUuid) {
      const b = fake.boxes.get(id);
      if (!b || !linked.has(id) || serviceUuid !== KARTBOX_UUIDS.service) return [];
      return [...b.chars.keys()];
    },
    async read(id, _svc, char) {
      const v = fake.boxes.get(id)?.chars.get(char);
      if (!v || !linked.has(id)) throw new Error('read failed');
      return v;
    },
    async write(id, _svc, char, data) {
      if (!linked.has(id)) throw new Error('not connected');
      fake.writes.push({ id, char, data: [...data] });
    },
    monitor(id, _svc, char, onValue) {
      const m: Monitor = { id, char, cb: onValue };
      monitors.push(m);
      return () => {
        monitors = monitors.filter((x) => x !== m);
      };
    },
    onDisconnected(id, cb): Unsubscribe {
      const l: DiscListener = { id, cb };
      discListeners.push(l);
      return () => {
        discListeners = discListeners.filter((x) => x !== l);
      };
    },

    notify(id, char, data) {
      if (!linked.has(id)) return;
      fake.boxes.get(id)?.chars.set(char, data);
      for (const m of [...monitors]) if (m.id === id && m.char === char) m.cb(data);
    },
    notifyPosition(id, f) {
      fake.notify(id, KARTBOX_UUIDS.position, encodePosition(f));
    },
    notifyImu(id, f) {
      fake.notify(id, KARTBOX_UUIDS.imu, encodeImu(f));
    },
    notifyStatus(id, s) {
      fake.notify(id, KARTBOX_UUIDS.status, encodeStatus(s));
    },
    dropLink(id) {
      unlink(id, new Error('link lost'));
    },
  };
  return fake;
}

/** A valid 3D-fix position frame. */
export function posFrame(iTOW: number, seq: number, o: Partial<PositionFrame> = {}): PositionFrame {
  return {
    iTOW,
    lat: 45.123456,
    lon: 4.654321,
    speed: 15,
    heading: 90,
    hAcc: 1.2,
    sats: 18,
    fixType: 3,
    fixOk: true,
    seq: seq & 0xff,
    ...o,
  };
}
