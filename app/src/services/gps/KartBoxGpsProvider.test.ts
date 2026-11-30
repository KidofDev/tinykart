import type { GpsFix, ImuSample } from '@chrono/timing-core';

import type { GpsSourceStatus } from '../contracts';
import { memoryStore } from '../ble/adapter';
import { createKartBoxClient, type KartBoxClientImpl } from '../ble/KartBoxClient';
import { createFakeBle, makeBox, posFrame, type FakeBle } from '../ble/testing/fakeBle';
import { createKartBoxGpsProvider } from './KartBoxGpsProvider';
import { createFakeTimers, type FakeTimers } from './testing/fakeTimers';

let ble: FakeBle;
let timers: FakeTimers;
let client: KartBoxClientImpl;

beforeEach(async () => {
  ble = createFakeBle([makeBox('A', 1)]);
  timers = createFakeTimers(50_000);
  client = createKartBoxClient({ adapter: ble, store: memoryStore(), timers });
  await client.connect('A');
});

function makeProvider() {
  const p = createKartBoxGpsProvider(client, { timers });
  const fixes: GpsFix[] = [];
  const imu: ImuSample[] = [];
  const statuses: GpsSourceStatus[] = [];
  p.onFix((f) => fixes.push(f));
  p.onImu?.((s) => imu.push(s));
  p.onStatus((s) => statuses.push(s));
  return { p, fixes, imu, statuses };
}

/** sends n frames at 25 Hz starting at iTOW, advancing the fake clock between them */
function stream(iTOW: number, seq: number, n: number, stepMs = 40) {
  for (let i = 0; i < n; i++) {
    ble.notifyPosition('A', posFrame(iTOW + i * stepMs, seq + i));
    timers.advance(stepMs);
  }
}

describe('KartBoxGpsProvider', () => {
  it('stamps fixes with the GPS iTOW, never with the receive time', async () => {
    const { p, fixes } = makeProvider();
    await p.start();
    ble.notifyPosition('A', posFrame(100_000, 0));
    timers.advance(500); // BLE latency jitter must not matter
    ble.notifyPosition('A', posFrame(100_040, 1));
    timers.advance(3);
    ble.notifyPosition('A', posFrame(100_080, 2));
    expect(fixes.map((f) => f.t)).toEqual([0, 40, 80]);
    expect(fixes[0]).toMatchObject({ source: 'kartbox', sats: 18, fixType: 3, heading: 90 });
  });

  it('handles the GPS week rollover via the ItowClock', async () => {
    const { p, fixes } = makeProvider();
    await p.start();
    ble.notifyPosition('A', posFrame(604_799_960, 0));
    ble.notifyPosition('A', posFrame(0, 1));
    expect(fixes.map((f) => f.t)).toEqual([0, 40]);
  });

  it('emits no fix without a valid 2D/3D fix, and no heading when stopped', async () => {
    const { p, fixes } = makeProvider();
    await p.start();
    ble.notifyPosition('A', posFrame(1000, 0, { fixType: 1 }));
    ble.notifyPosition('A', posFrame(1040, 1, { fixOk: false }));
    ble.notifyPosition('A', posFrame(1080, 2, { speed: 0.5 }));
    expect(fixes).toHaveLength(1);
    expect(fixes[0]?.heading).toBeNull();
  });

  it('measures rate, quality and lost frames', async () => {
    const { p, statuses } = makeProvider();
    await p.start();
    expect(statuses.at(-1)?.state).toBe('starting');
    stream(1000, 0, 50); // 2 s at 25 Hz
    let s = statuses.at(-1)!;
    expect(s.state).toBe('active');
    expect(s.rateHz).toBeGreaterThanOrEqual(24);
    expect(s.quality).toBe('good');
    // drop 3 frames (seq 50,51,52 missing)
    stream(1000 + 53 * 40, 53, 10);
    s = statuses.at(-1)!;
    expect(s.lostFrames).toBe(3);
  });

  it('goes lost after 2 s of silence and on disconnection', async () => {
    const { p, statuses } = makeProvider();
    await p.start();
    stream(1000, 0, 10);
    timers.advance(2500);
    expect(statuses.at(-1)?.state).toBe('lost');
    expect(statuses.at(-1)?.quality).toBe('none');
    stream(5000, 10, 3);
    expect(statuses.at(-1)?.state).toBe('active');
    await client.disconnect();
    timers.advance(500);
    expect(statuses.at(-1)?.state).toBe('lost');
  });

  it('keeps a continuous clock across a reconnection (seq restarts, iTOW continues)', async () => {
    const { p, fixes, statuses } = makeProvider();
    await p.start();
    stream(10_000, 200, 3);
    stream(10_160, 205, 2); // 2 lost before the drop
    ble.dropLink('A');
    timers.advance(1000);
    await timers.flush();
    expect(client.isConnected()).toBe(true);
    stream(12_000, 0, 5); // box rebooted: seq from 0
    expect(fixes.at(-1)?.t).toBe(2160);
    expect(statuses.at(-1)?.lostFrames).toBe(2); // kept, the seq restart is not a loss
  });

  it('forwards IMU samples on the same clock', async () => {
    const { p, imu } = makeProvider();
    await p.start();
    ble.notifyPosition('A', posFrame(5000, 0));
    ble.notifyImu('A', { iTOW: 5040, ax: 0.25, ay: -0.5, az: 1, gx: 1, gy: 2, gz: 3 });
    expect(imu).toEqual([{ t: 40, ax: 0.25, ay: -0.5, az: 1, gx: 1, gy: 2, gz: 3 }]);
  });

  it('ignores frames when stopped and is idempotent', async () => {
    const { p, fixes, statuses } = makeProvider();
    await p.start();
    await p.start();
    await p.stop();
    await p.stop();
    ble.notifyPosition('A', posFrame(1000, 0));
    ble.notifyImu('A', { iTOW: 1000, ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 });
    expect(fixes).toHaveLength(0);
    expect(statuses.at(-1)?.state).toBe('idle');
  });

  describe('screen-locked keep-alive (Android foreground service)', () => {
    function withKeepAlive(result: 'ok' | 'null' | 'throw' | 'pending') {
      const released = { n: 0 };
      let resolvePending: (u: () => void) => void = () => undefined;
      const keepAlive = jest.fn(async () => {
        if (result === 'null') return null;
        if (result === 'throw') throw new Error('refused');
        if (result === 'pending') {
          return new Promise<() => void>((r) => {
            resolvePending = r;
          });
        }
        return () => {
          released.n++;
        };
      });
      const p = createKartBoxGpsProvider(client, { timers, keepAlive });
      const statuses: GpsSourceStatus[] = [];
      p.onStatus((s) => statuses.push(s));
      return { p, keepAlive, released, statuses, resolve: (u: () => void) => resolvePending(u) };
    }

    it('holds the keep-alive for the whole session when background is on', async () => {
      const { p, keepAlive, released, statuses } = withKeepAlive('ok');
      await p.start({ background: true });
      expect(keepAlive).toHaveBeenCalledTimes(1);
      expect(statuses.at(-1)?.error).toBeUndefined();
      await p.stop();
      expect(released.n).toBe(1);
    });

    it('never asks for it without background', async () => {
      const { p, keepAlive } = withKeepAlive('ok');
      await p.start();
      await p.stop();
      await p.start({ background: false });
      expect(keepAlive).not.toHaveBeenCalled();
    });

    it.each(['null', 'throw'] as const)(
      'reports backgroundUnavailable when refused (%s) and keeps working',
      async (r) => {
        const { p, statuses } = withKeepAlive(r);
        await p.start({ background: true });
        expect(statuses.at(-1)?.error).toBe('backgroundUnavailable');
        ble.notifyPosition('A', posFrame(1000, 0));
        expect(statuses.at(-1)?.state).toBe('active');
        await p.stop();
        expect(statuses.at(-1)?.error).toBeUndefined();
      },
    );

    it('releases a keep-alive obtained after stop()', async () => {
      const { p, released, resolve } = withKeepAlive('pending');
      const starting = p.start({ background: true });
      await p.stop();
      resolve(() => {
        released.n++;
      });
      await starting;
      expect(released.n).toBe(1);
    });
  });

  it('is exposed by the client as asGpsProvider()', () => {
    const p = client.asGpsProvider();
    expect(p.kind).toBe('kartbox');
    expect(client.asGpsProvider()).toBe(p);
  });
});
