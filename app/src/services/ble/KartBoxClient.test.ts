import { KARTBOX_UUIDS } from '@chrono/kartbox-protocol';

import { createFakeTimers, type FakeTimers } from '../gps/testing/fakeTimers';
import { memoryStore, type KeyValueStore } from './adapter';
import {
  createKartBoxClient,
  PAIRED_ID_KEY,
  REQUESTED_MTU,
  type KartBoxClientImpl,
} from './KartBoxClient';
import { createFakeBle, makeBox, type FakeBle } from './testing/fakeBle';

let ble: FakeBle;
let timers: FakeTimers;
let store: KeyValueStore;
let client: KartBoxClientImpl;

function setup(boxes = [makeBox('A', 1), makeBox('B', 0)], init: Record<string, string> = {}) {
  ble = createFakeBle(boxes);
  timers = createFakeTimers(1000);
  store = memoryStore(init);
  client = createKartBoxClient({
    adapter: ble,
    store,
    timers,
    reconnectInitialMs: 1000,
    reconnectMaxMs: 4000,
  });
}

beforeEach(() => setup());

describe('ensureReady', () => {
  it('returns true when permissions are granted and Bluetooth is on', async () => {
    expect(await client.ensureReady()).toBe(true);
    expect(client.getSnapshot().bluetooth).toBe('on');
    expect(client.getSnapshot().error).toBeNull();
  });

  it('{ request: false } only checks permissions, never prompts', async () => {
    expect(await client.ensureReady({ request: false })).toBe(true);
    expect(ble.prompts).toBe(0);
    ble.permission = false;
    expect(await client.ensureReady({ request: false })).toBe(false);
    expect(ble.prompts).toBe(0);
    expect(client.getSnapshot().error).toBe('permissionDenied');
    await client.ensureReady();
    expect(ble.prompts).toBe(1);
  });

  it('reports a refused permission', async () => {
    ble.permission = false;
    expect(await client.ensureReady()).toBe(false);
    expect(client.getSnapshot().error).toBe('permissionDenied');
  });

  it('reports Bluetooth off / unsupported', async () => {
    ble.btState = 'off';
    expect(await client.ensureReady()).toBe(false);
    expect(client.getSnapshot().error).toBe('bluetoothOff');
    ble.btState = 'unsupported';
    expect(await client.ensureReady()).toBe(false);
    expect(client.getSnapshot().error).toBe('bluetoothUnsupported');
    ble.btState = 'on';
    expect(await client.ensureReady()).toBe(true);
    expect(client.getSnapshot().error).toBeNull();
  });

  it('waits for the adapter to leave the unknown state (iOS start-up)', async () => {
    ble.btState = 'unknown';
    const p = client.ensureReady();
    await timers.flush();
    ble.setBtState('on');
    expect(await p).toBe(true);
  });

  it('gives up waiting after stateWaitMs', async () => {
    ble.btState = 'unknown';
    const p = client.ensureReady();
    await timers.flush();
    timers.advance(2000);
    expect(await p).toBe(false);
    expect(client.getSnapshot().error).toBe('bluetoothOff');
  });

  it('treats a throwing permission request as refused', async () => {
    ble.requestPermissions = async () => {
      throw new Error('boom');
    };
    expect(await client.ensureReady()).toBe(false);
  });
});

describe('scan', () => {
  it('filters by the KartBox service UUID and reports boxes', () => {
    const found: string[] = [];
    client.scan((b) => found.push(`${b.id}:${b.name}:${b.rssi}`));
    expect(ble.scanFilter).toEqual([KARTBOX_UUIDS.service]);
    expect(client.getSnapshot().state).toBe('scanning');
    ble.advertise('A');
    expect(found).toEqual(['A:KartBox-A:-60']);
  });

  it('stops after the timeout or when unsubscribed', () => {
    client.scan(() => undefined, 5000);
    timers.advance(5000);
    expect(ble.scanning).toBe(false);
    expect(client.getSnapshot().state).toBe('idle');
    const stop = client.scan(() => undefined);
    stop();
    expect(ble.scanning).toBe(false);
  });

  it('ignores devices after stop and reports scan errors', () => {
    const found: string[] = [];
    const stop = client.scan((b) => found.push(b.id));
    ble.failScan();
    expect(client.getSnapshot().error).toBe('scanFailed');
    expect(ble.scanning).toBe(false);
    stop();
    ble.advertise('A');
    expect(found).toEqual([]);
  });

  it('defaults the name when the box does not advertise one', () => {
    const names: string[] = [];
    ble.startScan = (_u, onDevice) => {
      onDevice({ id: 'X', name: null, rssi: null });
    };
    client.scan((b) => names.push(b.name));
    expect(names).toEqual(['KartBox']);
  });
});

describe('connect', () => {
  it('connects to a v1 box: MTU 247, high priority, info, status, pairing', async () => {
    const info = await client.connect('A');
    expect(ble.connectCalls).toEqual([{ id: 'A', mtu: REQUESTED_MTU }]);
    expect(ble.highPriorityCalls).toEqual(['A']);
    expect(info?.firmware).toEqual({ major: 1, minor: 0, patch: 0 });
    const s = client.getSnapshot();
    expect(s.state).toBe('connected');
    expect(s.protocolVersion).toBe(1);
    expect(s.status?.batteryPct).toBe(80);
    expect(client.isConnected()).toBe(true);
    expect(await client.getPairedId()).toBe('A');
  });

  it('connects to a legacy v0 box and returns null', async () => {
    expect(await client.connect('B')).toBeNull();
    expect(client.getSnapshot().protocolVersion).toBe(0);
  });

  it('rejects a device without the position characteristic', async () => {
    const box = makeBox('C', 0);
    box.chars.delete(KARTBOX_UUIDS.position);
    ble.boxes.set('C', box);
    await expect(client.connect('C')).rejects.toThrow('notKartBox');
    expect(ble.isLinked('C')).toBe(false);
    expect(client.getSnapshot().error).toBe('notKartBox');
  });

  it('reports connection failures', async () => {
    ble.boxes.get('A')!.unreachable = true;
    await expect(client.connect('A')).rejects.toThrow('connectFailed');
    expect(client.getSnapshot().state).toBe('idle');
    expect(await client.getPairedId()).toBeNull();
  });

  it('emits connection events and disconnects on request', async () => {
    const events: boolean[] = [];
    client.onConnection((c) => events.push(c));
    await client.connect('A');
    await client.disconnect();
    expect(events).toEqual([true, false]);
    expect(ble.isLinked('A')).toBe(false);
    expect(client.getSnapshot().state).toBe('idle');
    timers.advance(60000);
    expect(ble.connectCalls).toHaveLength(1); // no auto-reconnect after a wanted disconnect
  });

  it('switches box when connecting to another one', async () => {
    await client.connect('A');
    await client.connect('B');
    expect(ble.isLinked('A')).toBe(false);
    expect(ble.isLinked('B')).toBe(true);
  });

  it('forget() disconnects and clears the remembered box', async () => {
    await client.connect('A');
    await client.forget();
    expect(await client.getPairedId()).toBeNull();
    expect(client.getSnapshot().deviceId).toBeNull();
  });
});

describe('notifications', () => {
  it('decodes status and applies the low-battery hysteresis', async () => {
    const pcts: number[] = [];
    client.onStatus((s) => pcts.push(s.batteryPct));
    await client.connect('A');
    ble.notifyStatus('A', { batteryPct: 14, charging: false, batteryMv: 3500 });
    expect(client.getSnapshot().lowBattery).toBe(true);
    ble.notifyStatus('A', { batteryPct: 20, charging: false, batteryMv: 3600 });
    expect(client.getSnapshot().lowBattery).toBe(true); // hysteresis
    ble.notifyStatus('A', { batteryPct: 20, charging: true, batteryMv: 3600 });
    expect(client.getSnapshot().lowBattery).toBe(false);
    expect(pcts).toEqual([80, 14, 20, 20]);
  });

  it('ignores truncated frames', async () => {
    const got: unknown[] = [];
    client.onPosition((f) => got.push(f));
    await client.connect('A');
    ble.notify('A', KARTBOX_UUIDS.position, new Uint8Array(5));
    ble.notify('A', KARTBOX_UUIDS.status, new Uint8Array(1));
    expect(got).toEqual([]);
  });

  it('forwards IMU frames from v1 boxes and info updates', async () => {
    const imu: number[] = [];
    client.onImuFrame((f) => imu.push(f.iTOW));
    await client.connect('A');
    ble.notifyImu('A', { iTOW: 1234, ax: 0.5, ay: 0, az: 1, gx: 0, gy: 0, gz: 10 });
    expect(imu).toEqual([1234]);
    const bytes = ble.boxes.get('A')!.chars.get(KARTBOX_UUIDS.info)!.slice();
    bytes[6] = 10;
    ble.notify('A', KARTBOX_UUIDS.info, bytes);
    expect(client.getSnapshot().info?.gpsRateHz).toBe(10);
  });
});

describe('commands', () => {
  it('v1: setRate / setImu / factoryReset use opcodes', async () => {
    await client.connect('A');
    await client.setRate(10, 3);
    await client.setImu(true);
    await client.factoryReset();
    expect(ble.writes.map((w) => w.data[0])).toEqual([0xa1, 0xa2, 0xa4]);
    expect(ble.commands()).toEqual([
      { type: 'setRate', hz: 10, gnssMask: 3 },
      { type: 'imu', enabled: true },
      { type: 'factoryReset' },
    ]);
  });

  it('v0: setRate is the legacy 2-byte frame, the rest is unsupported', async () => {
    await client.connect('B');
    await client.setRate(25, 15);
    expect(ble.writes[0]?.data).toEqual([25, 15]);
    await expect(client.setImu(true)).rejects.toThrow('unsupported');
    await expect(client.factoryReset()).rejects.toThrow('unsupported');
    await expect(client.enterDfu()).rejects.toThrow('unsupported');
  });

  it('rejects commands when not connected', async () => {
    await expect(client.setRate(25, 15)).rejects.toThrow('notConnected');
  });

  it('maps write errors to commandFailed', async () => {
    await client.connect('A');
    ble.write = async () => {
      throw new Error('gatt');
    };
    await expect(client.setRate(25, 15)).rejects.toThrow('commandFailed');
  });

  it('enterDfu sends the magic, enters dfu state and does not reconnect', async () => {
    await client.connect('A');
    await client.enterDfu();
    expect(ble.writes[0]?.data).toEqual([0xa3, 0x44, 0x46]);
    expect(client.getSnapshot().state).toBe('dfu');
    ble.dropLink('A');
    timers.advance(60000);
    await timers.flush();
    expect(ble.connectCalls).toHaveLength(1);
    expect(client.getSnapshot().state).toBe('dfu');
  });
});

describe('automatic reconnection', () => {
  it('reconnects with exponential back-off after a link loss', async () => {
    await client.connect('A');
    const box = ble.boxes.get('A')!;
    box.unreachable = true;
    ble.dropLink('A');
    expect(client.getSnapshot().state).toBe('reconnecting');
    expect(client.isConnected()).toBe(false);

    timers.advance(1000); // attempt 1
    await timers.flush();
    expect(ble.connectCalls).toHaveLength(2);
    expect(client.getSnapshot().reconnectAttempt).toBe(1);

    timers.advance(1999);
    await timers.flush();
    expect(ble.connectCalls).toHaveLength(2);
    timers.advance(1); // attempt 2 after 2 s
    await timers.flush();
    expect(ble.connectCalls).toHaveLength(3);

    box.unreachable = false;
    timers.advance(4000); // attempt 3 after 4 s (cap)
    await timers.flush();
    expect(client.getSnapshot().state).toBe('connected');
    expect(client.getSnapshot().reconnectAttempt).toBe(0);
  });

  it('autoConnect() reconnects to the remembered box at start-up', async () => {
    setup([makeBox('A', 1)], { [PAIRED_ID_KEY]: 'A', 'kartbox.pairedName': 'Mon boîtier' });
    expect(await client.autoConnect()).toBe(true);
    expect(client.getSnapshot().state).toBe('connected');
    expect(await client.autoConnect()).toBe(true); // already connected
  });

  it('autoConnect() keeps retrying in the background when the box is off', async () => {
    setup([makeBox('A', 1)], { [PAIRED_ID_KEY]: 'A' });
    ble.boxes.get('A')!.unreachable = true;
    expect(await client.autoConnect()).toBe(false);
    expect(client.getSnapshot().state).toBe('reconnecting');
    ble.boxes.get('A')!.unreachable = false;
    timers.advance(1000);
    await timers.flush();
    expect(client.isConnected()).toBe(true);
  });

  it('autoConnect() does nothing without a paired box', async () => {
    expect(await client.autoConnect()).toBe(false);
    expect(ble.connectCalls).toHaveLength(0);
  });
});
