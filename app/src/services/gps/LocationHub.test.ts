import type { GpsFix, ImuSample } from '@chrono/timing-core';

import type { GpsSourceStatus } from '../contracts';
import { memoryStore } from '../ble/adapter';
import { createKartBoxClient } from '../ble/KartBoxClient';
import { createFakeBle, makeBox, posFrame } from '../ble/testing/fakeBle';
import { createKartBoxGpsProvider } from './KartBoxGpsProvider';
import { createLocationHub, type LocationHubImpl } from './LocationHub';
import { createReplayGpsProvider } from './ReplayGpsProvider';
import { createFakeTimers, type FakeTimers } from './testing/fakeTimers';
import { createControlledProvider, type ControlledProvider } from './testing/fakes';

let timers: FakeTimers;
let kb: ControlledProvider;
let phone: ControlledProvider;
let hub: LocationHubImpl;
let fixes: GpsFix[];
let statuses: GpsSourceStatus[];

const EPOCH = 1_750_000_000_000;

beforeEach(() => {
  timers = createFakeTimers(10_000);
  kb = createControlledProvider('kartbox');
  phone = createControlledProvider('phone');
  hub = createLocationHub({
    kartbox: kb,
    phone,
    timers,
    replay: (src) => createReplayGpsProvider(src, { timers }),
  });
  fixes = [];
  statuses = [];
  hub.onFix((f) => fixes.push(f));
  hub.onStatus((s) => statuses.push(s));
});

afterEach(async () => {
  await hub.stop();
});

/** KartBox fixes at 25 Hz on its own clock (ms since session start) */
function kbRun(fromT: number, n: number) {
  for (let i = 0; i < n; i++) {
    kb.emitFix({ t: fromT + i * 40 });
    timers.advance(40);
  }
}

/** phone fixes at 1 Hz on epoch ms */
function phoneRun(fromEpoch: number, n: number) {
  for (let i = 0; i < n; i++) {
    phone.emitFix({ t: fromEpoch + i * 1000 });
    timers.advance(1000);
  }
}

const isMonotonic = (xs: GpsFix[]) => xs.every((f, i) => i === 0 || f.t > xs[i - 1]!.t);

describe('LocationHub', () => {
  it('uses the KartBox when it delivers and does not start the phone', async () => {
    await hub.start();
    expect(kb.running).toBe(true);
    kbRun(0, 50);
    expect(fixes).toHaveLength(50);
    expect(fixes[0]?.t).toBe(0);
    expect(phone.starts).toBe(0);
    expect(hub.getSnapshot().active).toBe('kartbox');
    expect(hub.getSnapshot().fallback).toBe(false);
  });

  it('falls back to the phone after 2 s without KartBox fixes and comes back', async () => {
    await hub.start();
    kbRun(0, 25); // 1 s of KartBox
    timers.advance(1900);
    expect(phone.running).toBe(false);
    timers.advance(250); // > 2 s since the last KartBox fix
    await timers.flush();
    expect(phone.running).toBe(true);
    expect(hub.getSnapshot().active).toBeNull();

    phoneRun(EPOCH, 3);
    expect(hub.getSnapshot().active).toBe('phone');
    expect(hub.getSnapshot().fallback).toBe(true);
    expect(hub.getSnapshot().fallbackCount).toBe(1);
    const phoneFixes = fixes.filter((f) => f.source === 'phone');
    expect(phoneFixes).toHaveLength(3);

    // KartBox back: immediate switch, phone fixes ignored
    kbRun(10_000, 5);
    phone.emitFix({ t: EPOCH + 3000 });
    expect(hub.getSnapshot().active).toBe('kartbox');
    expect(fixes.at(-1)?.source).toBe('kartbox');
    expect(isMonotonic(fixes)).toBe(true);
  });

  it('keeps one continuous session clock across switches', async () => {
    await hub.start();
    kbRun(0, 25); // t 0..960
    const lastKb = fixes.at(-1)!;
    const wallAtLastKb = timers.now() - 40; // each fix is emitted before the 40 ms step
    timers.advance(2250);
    await timers.flush();
    phone.emitFix({ t: EPOCH });
    const firstPhone = fixes.at(-1)!;
    expect(firstPhone.source).toBe('phone');
    // gap on the session clock = real elapsed time since the last KartBox fix
    expect(firstPhone.t - lastKb.t).toBe(timers.now() - wallAtLastKb);
    timers.advance(1000);
    phone.emitFix({ t: EPOCH + 1000 });
    expect(fixes.at(-1)!.t - firstPhone.t).toBe(1000); // phone deltas preserved
    // back to KartBox with an unrelated clock value: still forward
    kb.emitFix({ t: 5 });
    expect(fixes.at(-1)!.t).toBeGreaterThan(firstPhone.t + 1000);
    kb.emitFix({ t: 45 });
    expect(fixes.at(-1)!.t - fixes.at(-2)!.t).toBe(40);
    expect(isMonotonic(fixes)).toBe(true);
  });

  it('drops fixes that would move the clock backwards', async () => {
    await hub.start();
    kb.emitFix({ t: 1000 });
    kb.emitFix({ t: 1000 });
    kb.emitFix({ t: 960 });
    kb.emitFix({ t: 1040 });
    expect(fixes.map((f) => f.t)).toEqual([1000, 1040]);
  });

  it('uses the phone when no KartBox is connected at start (after the fallback delay)', async () => {
    await hub.start();
    timers.advance(2000);
    await timers.flush();
    expect(phone.running).toBe(true);
    phoneRun(EPOCH, 2);
    expect(fixes.map((f) => f.t)).toEqual([EPOCH, EPOCH + 1000]); // first source: untouched
    expect(hub.getStatus().kind).toBe('phone');
  });

  it('stops the standby phone after 30 s of stable KartBox', async () => {
    await hub.start();
    timers.advance(2250);
    await timers.flush();
    expect(phone.running).toBe(true);
    phoneRun(EPOCH, 2);
    kbRun(0, 25 * 29);
    expect(phone.running).toBe(true);
    kbRun(29 * 1000, 25 * 2);
    await timers.flush();
    expect(phone.running).toBe(false);
    expect(hub.getSnapshot().active).toBe('kartbox');
  });

  it('forwards the active source status (rate, quality, lostFrames)', async () => {
    await hub.start();
    kb.emitFix({ t: 0 });
    kb.emitStatus({ lostFrames: 7, rateHz: 24.5, quality: 'good' });
    const s = hub.getStatus();
    expect(s).toMatchObject({ kind: 'kartbox', lostFrames: 7, rateHz: 24.5, quality: 'good' });
    expect(statuses.at(-1)).toBe(s);
    phone.emitStatus({ quality: 'poor' }); // phone not running: ignored
    expect(hub.getStatus()).toBe(s);
    expect(hub.getSnapshot().sources.kartbox?.lostFrames).toBe(7);
    expect(hub.getSnapshot().sources.phone?.state).toBe('idle');
  });

  it('forwards IMU samples of the active KartBox on the session clock', async () => {
    const imu: ImuSample[] = [];
    hub.onImu((s) => imu.push(s));
    await hub.start();
    kb.emitImu({ t: 0, ax: 0, ay: 0, az: 1 }); // before any fix: not active yet
    kb.emitFix({ t: 0 });
    kb.emitImu({ t: 20, ax: 0.1, ay: 0.2, az: 1 });
    expect(imu).toEqual([{ t: 20, ax: 0.1, ay: 0.2, az: 1 }]);
  });

  it('passes background only when asked (user setting), to every source', async () => {
    await hub.start();
    expect(kb.lastStartOpts).toEqual({ background: false });
    await hub.stop();
    await hub.start({ background: true });
    expect(kb.lastStartOpts).toEqual({ background: true });
    timers.advance(2250); // fallback: the phone gets it too
    await timers.flush();
    expect(phone.lastStartOpts).toEqual({ background: true });
    await hub.stop();
    await hub.start({ preferred: 'phone', background: false });
    expect(phone.lastStartOpts).toEqual({ background: false });
  });

  it("preferred: 'phone' never starts the KartBox", async () => {
    await hub.start({ preferred: 'phone' });
    expect(kb.starts).toBe(0);
    expect(phone.running).toBe(true);
    phone.emitFix({ t: EPOCH });
    expect(fixes).toHaveLength(1);
    expect(hub.getSnapshot().fallback).toBe(false);
  });

  it('replay mode uses only the replay provider', async () => {
    const rec: GpsFix[] = [0, 100, 200].map((t) => ({
      t,
      lat: 45,
      lon: 4,
      speed: 10,
      heading: 0,
      hAcc: 1,
      source: 'kartbox',
    }));
    await hub.start({ replay: { fixes: rec, speed: 1 } });
    timers.advance(250);
    expect(kb.starts + phone.starts).toBe(0);
    expect(fixes.map((f) => [f.t, f.source])).toEqual([
      [0, 'replay'],
      [100, 'replay'],
      [200, 'replay'],
    ]);
  });

  it('works without a KartBox provider (phone only) and reports start errors', async () => {
    const h = createLocationHub({ phone, timers });
    phone.failNextStart = new Error('permissionDenied');
    await h.start();
    expect(h.getStatus()).toMatchObject({
      kind: 'phone',
      state: 'error',
      error: 'permissionDenied',
    });
    await h.stop();
    await expect(
      createLocationHub({ timers }).start({ replay: { fixes: [], speed: 1 } }),
    ).rejects.toThrow('replayUnavailable');
  });

  it('stop() stops every source and goes idle; restart resets the clock', async () => {
    await hub.start();
    kbRun(0, 3);
    await hub.stop();
    expect(kb.running).toBe(false);
    expect(hub.getStatus().state).toBe('idle');
    expect(hub.getSnapshot().running).toBe(false);
    await hub.start();
    kb.emitFix({ t: 0 });
    expect(fixes.at(-1)?.t).toBe(0);
  });
});

describe('LocationHub + real KartBox provider over a fake BLE link', () => {
  it('falls back when the box disconnects and returns when it reconnects', async () => {
    const t = createFakeTimers(0);
    const ble = createFakeBle([makeBox('A', 1)]);
    const client = createKartBoxClient({ adapter: ble, store: memoryStore(), timers: t });
    await client.connect('A');
    const ph = createControlledProvider('phone');
    const h = createLocationHub({
      kartbox: createKartBoxGpsProvider(client, { timers: t }),
      phone: ph,
      timers: t,
    });
    const out: GpsFix[] = [];
    h.onFix((f) => out.push(f));
    await h.start();
    for (let i = 0; i < 25; i++) {
      ble.notifyPosition('A', posFrame(200_000 + i * 40, i));
      t.advance(40);
    }
    ble.boxes.get('A')!.unreachable = true;
    ble.dropLink('A');
    t.advance(2250);
    await t.flush();
    expect(ph.running).toBe(true);
    ph.emitFix({ t: EPOCH });
    expect(h.getSnapshot().active).toBe('phone');
    ble.boxes.get('A')!.unreachable = false;
    t.advance(4000); // reconnection back-off
    await t.flush();
    expect(client.isConnected()).toBe(true);
    ble.notifyPosition('A', posFrame(207_000, 0));
    expect(h.getSnapshot().active).toBe('kartbox');
    expect(out.every((f, i) => i === 0 || f.t > out[i - 1]!.t)).toBe(true);
    await h.stop();
  });
});
