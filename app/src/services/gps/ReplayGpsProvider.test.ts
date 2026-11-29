import type { GpsFix } from '@chrono/timing-core';

import type { GpsSourceStatus } from '../contracts';
import { createReplayGpsProvider } from './ReplayGpsProvider';
import { createFakeTimers, type FakeTimers } from './testing/fakeTimers';

const rec = (ts: number[], hAcc: number | null = 1): GpsFix[] =>
  ts.map((t, i) => ({
    t,
    lat: 45 + i * 1e-5,
    lon: 4,
    speed: 10,
    heading: 0,
    hAcc,
    source: 'kartbox',
  }));

let timers: FakeTimers;
beforeEach(() => {
  timers = createFakeTimers(0);
});

function run(fixes: GpsFix[], speed: number, loop = false) {
  const p = createReplayGpsProvider({ fixes, speed, loop }, { timers });
  const out: { t: number; at: number; source: string }[] = [];
  const statuses: GpsSourceStatus[] = [];
  let ended = 0;
  p.onFix((f) => out.push({ t: f.t, at: timers.now(), source: f.source }));
  p.onStatus((s) => statuses.push(s));
  p.onEnd(() => ended++);
  return { p, out, statuses, ended: () => ended };
}

describe('ReplayGpsProvider', () => {
  it('replays in real time with the recorded timestamps', async () => {
    const { p, out, ended } = run(rec([1000, 1100, 1300]), 1);
    await p.start();
    expect(out).toEqual([{ t: 1000, at: 0, source: 'replay' }]);
    timers.advance(100);
    timers.advance(200);
    expect(out.map((o) => [o.t, o.at])).toEqual([
      [1000, 0],
      [1100, 100],
      [1300, 300],
    ]);
    expect(ended()).toBe(1);
    expect(p.progress()).toBe(1);
  });

  it('plays ×4 faster but keeps the recorded t (real lap times)', async () => {
    const { p, out } = run(rec([0, 400, 800, 1200]), 4);
    await p.start();
    timers.advance(300);
    expect(out.map((o) => [o.t, o.at])).toEqual([
      [0, 0],
      [400, 100],
      [800, 200],
      [1200, 300],
    ]);
  });

  it('loops with a strictly increasing clock', async () => {
    const { p, out, ended } = run(rec([0, 100, 200]), 1, true);
    await p.start();
    timers.advance(1000);
    const ts = out.map((o) => o.t);
    expect(ts.slice(0, 7)).toEqual([0, 100, 200, 300, 400, 500, 600]);
    expect(ts.every((t, i) => i === 0 || t > ts[i - 1]!)).toBe(true);
    expect(ended()).toBe(0);
    expect(p.progress()).toBeGreaterThanOrEqual(0);
    await p.stop();
  });

  it('sorts input, drops duplicate timestamps, ignores an invalid speed', async () => {
    const { p, out } = run(rec([200, 0, 100, 100]), 0);
    await p.start();
    timers.advance(1000);
    expect(out.map((o) => o.t)).toEqual([0, 100, 200]);
  });

  it('reports status: active with quality, idle at the end', async () => {
    const { p, statuses } = run(rec([0, 40, 80, 120, 160], 3), 1);
    await p.start();
    expect(statuses[0]?.state).toBe('starting');
    timers.advance(80);
    expect(statuses.at(-1)).toMatchObject({
      kind: 'replay',
      state: 'active',
      quality: 'good',
      hAcc: 3,
    });
    timers.advance(100);
    expect(statuses.at(-1)?.state).toBe('idle');
  });

  it('stop() halts emission; restart begins again', async () => {
    const { p, out } = run(rec([0, 100, 200]), 1);
    await p.start();
    await p.start(); // no-op
    timers.advance(100);
    await p.stop();
    await p.stop();
    timers.advance(1000);
    expect(out).toHaveLength(2);
    expect(p.progress()).toBeCloseTo(2 / 3);
    await p.start();
    expect(out.at(-1)?.t).toBe(0);
  });

  it('ends immediately with no fixes', async () => {
    const { p, ended, out } = run([], 1);
    await p.start();
    expect(ended()).toBe(1);
    expect(out).toHaveLength(0);
    expect(p.progress()).toBe(1);
  });

  it('calls the onEnd option', async () => {
    const onEnd = jest.fn();
    const p = createReplayGpsProvider({ fixes: rec([0]), speed: 1 }, { timers, onEnd });
    await p.start();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
