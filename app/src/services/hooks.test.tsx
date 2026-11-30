import { act, renderHook } from '@testing-library/react-native';

import { memoryStore } from './ble/adapter';
import { useKartBox, useKartBoxAutoConnect, useKartBoxScan } from './ble/hooks';
import { createKartBoxClient } from './ble/KartBoxClient';
import { createFakeBle, makeBox } from './ble/testing/fakeBle';
import { useGpsFixes, useGpsStatus } from './gps/hooks';
import { createLocationHub } from './gps/LocationHub';
import { createFakeTimers } from './gps/testing/fakeTimers';
import { createControlledProvider } from './gps/testing/fakes';

jest.mock('react-native-ble-plx', () => ({}));

function setup(paired?: string) {
  const ble = createFakeBle([makeBox('A', 1, { rssi: -70 }), makeBox('B', 1, { rssi: -40 })]);
  const client = createKartBoxClient({
    adapter: ble,
    store: memoryStore(paired ? { 'kartbox.pairedId': paired } : {}),
    timers: createFakeTimers(),
  });
  return { ble, client };
}

describe('useKartBox', () => {
  it('follows the client snapshot', async () => {
    const { client } = setup();
    const { result } = await renderHook(() => useKartBox(client));
    expect(result.current.state).toBe('idle');
    expect(result.current.firmware.path).toBe('usb');
    await act(async () => {
      await client.connect('A');
    });
    expect(result.current.connected).toBe(true);
    expect(result.current.status?.batteryPct).toBe(80);
    expect(result.current.firmware.path).toBe('upToDate');
  });
});

describe('useKartBoxScan', () => {
  it('lists boxes by signal strength', async () => {
    const { ble, client } = setup();
    const { result, unmount } = await renderHook(() => useKartBoxScan(client));
    await act(async () => {
      await result.current.start(5000);
    });
    expect(result.current.scanning).toBe(true);
    await act(() => {
      ble.advertise('A');
      ble.advertise('B');
      ble.advertise('A');
    });
    expect(result.current.devices.map((d) => d.id)).toEqual(['B', 'A']);
    await act(() => result.current.stop());
    expect(ble.scanning).toBe(false);
    await unmount();
  });

  it('does not start the scan if unmounted while checking permissions', async () => {
    const { ble, client } = setup();
    let grant: (v: boolean) => void = () => undefined;
    ble.requestPermissions = () =>
      new Promise<boolean>((r) => {
        grant = r;
      });
    const { result, unmount } = await renderHook(() => useKartBoxScan(client));
    let starting: Promise<void> = Promise.resolve();
    await act(async () => {
      starting = result.current.start();
    });
    await unmount();
    grant(true);
    await starting;
    expect(ble.scanning).toBe(false);
  });

  it('reports Bluetooth problems instead of scanning', async () => {
    const { ble, client } = setup();
    ble.btState = 'off';
    const { result } = await renderHook(() => useKartBoxScan(client));
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.error).toBe('bluetoothOff');
    expect(result.current.scanning).toBe(false);
  });
});

describe('useKartBoxAutoConnect', () => {
  it('reconnects to the paired box on mount', async () => {
    const { ble, client } = setup('B');
    await renderHook(() => useKartBoxAutoConnect(client));
    await act(async () => {
      for (let i = 0; i < 10; i++) await Promise.resolve();
    });
    expect(ble.isLinked('B')).toBe(true);
    expect(ble.prompts).toBe(0); // check only, never a system prompt at start-up
  });

  it('does nothing (and never prompts) when the permission was revoked', async () => {
    const { ble, client } = setup('B');
    ble.permission = false;
    await renderHook(() => useKartBoxAutoConnect(client));
    await act(async () => {
      for (let i = 0; i < 10; i++) await Promise.resolve();
    });
    expect(ble.prompts).toBe(0);
    expect(ble.connectCalls).toHaveLength(0);
  });
});

describe('GPS hooks', () => {
  it('useGpsStatus follows the hub, useGpsFixes receives fixes', async () => {
    const timers = createFakeTimers();
    const kb = createControlledProvider('kartbox');
    const hub = createLocationHub({ kartbox: kb, timers });
    const seen: number[] = [];
    const { result } = await renderHook(() => {
      useGpsFixes((f) => seen.push(f.t), hub);
      return useGpsStatus(hub);
    });
    expect(result.current.running).toBe(false);
    await act(async () => {
      await hub.start();
    });
    await act(() => {
      kb.emitFix({ t: 0 });
      kb.emitStatus({ rateHz: 25 });
    });
    expect(result.current.active).toBe('kartbox');
    expect(result.current.status.rateHz).toBe(25);
    expect(seen).toEqual([0]);
    await act(async () => {
      await hub.stop();
    });
  });
});
