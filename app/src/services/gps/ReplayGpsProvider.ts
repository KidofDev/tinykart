/**
 * Replays recorded fixes (simulator, demo mode, screenshots, tests).
 * - Emission schedule: fix i is due `(t_i − t_0) / speed` ms after start (wall clock).
 * - Emitted `t` stays the RECORDED time, not the accelerated one, so the timing engine
 *   computes real lap times even at ×8.
 * - Loop: each new pass is shifted by the recording length plus one median gap, so `t`
 *   stays strictly increasing.
 * - Time source injectable (`timers`) for deterministic tests.
 */
import type { GpsFix } from '@chrono/timing-core';

import type { GpsProvider, GpsSourceStatus, ReplaySource, Unsubscribe } from '../contracts';
import { signalQuality } from './quality';
import { createEmitter, createRateMeter, realTimers, type Timers } from './util';

export interface ReplayProviderOptions {
  timers?: Timers;
  /** Called once when a non-looping replay has emitted its last fix. */
  onEnd?: () => void;
}

export interface ReplayGpsProvider extends GpsProvider {
  /** 0..1 position in the recording (current pass). */
  progress(): number;
  onEnd(cb: () => void): Unsubscribe;
}

function medianGap(fixes: readonly GpsFix[]): number {
  const gaps: number[] = [];
  for (let i = 1; i < fixes.length; i++) {
    const a = fixes[i - 1];
    const b = fixes[i];
    if (a && b && b.t > a.t) gaps.push(b.t - a.t);
  }
  if (!gaps.length) return 1000;
  gaps.sort((x, y) => x - y);
  return gaps[Math.floor(gaps.length / 2)] ?? 1000;
}

export function createReplayGpsProvider(
  source: ReplaySource,
  opts: ReplayProviderOptions = {},
): ReplayGpsProvider {
  const timers = opts.timers ?? realTimers;
  // sorted copy, strictly increasing t (duplicates dropped)
  const fixes: GpsFix[] = [];
  for (const f of [...source.fixes].sort((a, b) => a.t - b.t)) {
    const prev = fixes[fixes.length - 1];
    if (!prev || f.t > prev.t) fixes.push(f);
  }
  const speed = source.speed > 0 && Number.isFinite(source.speed) ? source.speed : 1;
  const loop = source.loop ?? false;
  const first = fixes[0];
  const lastFix = fixes[fixes.length - 1];
  const t0 = first?.t ?? 0;
  const passLength = first && lastFix ? lastFix.t - t0 + medianGap(fixes) : 0;

  const fixE = createEmitter<GpsFix>();
  const statusE = createEmitter<GpsSourceStatus>();
  const endE = createEmitter<undefined>();
  if (opts.onEnd) endE.on(opts.onEnd);
  const meter = createRateMeter(2000);

  let running = false;
  let finished = false;
  let index = 0;
  let pass = 0;
  let startedAt = 0;
  let handle: unknown = null;
  let lastHAcc: number | null = null;
  let status: GpsSourceStatus = {
    kind: 'replay',
    state: 'idle',
    rateHz: 0,
    quality: 'none',
    hAcc: null,
    sats: null,
    lostFrames: 0,
  };

  const setStatus = (state: GpsSourceStatus['state']) => {
    const now = timers.now();
    const rateHz = state === 'active' ? meter.rate(now) : 0;
    const next: GpsSourceStatus = {
      kind: 'replay',
      state,
      rateHz,
      quality: state === 'active' ? signalQuality('replay', lastHAcc, rateHz) : 'none',
      hAcc: lastHAcc,
      sats: null,
      lostFrames: 0,
    };
    const changed =
      next.state !== status.state ||
      next.quality !== status.quality ||
      next.rateHz !== status.rateHz ||
      next.hAcc !== status.hAcc;
    status = next;
    if (changed) statusE.emit(status);
  };

  /** wall-clock due time (ms after start) of fix `i` in pass `p` */
  const dueAt = (i: number, p: number) => ((fixes[i]?.t ?? t0) - t0 + p * passLength) / speed;

  const tick = () => {
    handle = null;
    if (!running) return;
    const elapsed = timers.now() - startedAt;
    let emitted = 0;
    while (running && dueAt(index, pass) <= elapsed) {
      const f = fixes[index];
      if (!f) break;
      meter.push(timers.now());
      lastHAcc = f.hAcc;
      fixE.emit({ ...f, t: f.t + pass * passLength, source: 'replay' });
      emitted++;
      index++;
      if (index >= fixes.length) {
        if (loop && passLength > 0) {
          index = 0;
          pass++;
        } else {
          finish();
          return;
        }
      }
    }
    if (!running) return;
    if (emitted) setStatus('active');
    const wait = Math.max(0, dueAt(index, pass) - (timers.now() - startedAt));
    handle = timers.setTimeout(tick, wait);
  };

  const finish = () => {
    running = false;
    finished = true;
    setStatus('idle');
    endE.emit(undefined);
  };

  return {
    kind: 'replay',
    async start() {
      if (running) return;
      if (!fixes.length) {
        finished = true;
        setStatus('idle');
        endE.emit(undefined);
        return;
      }
      running = true;
      finished = false;
      index = 0;
      pass = 0;
      meter.reset();
      startedAt = timers.now();
      setStatus('starting');
      tick();
    },
    async stop() {
      if (!running) return;
      running = false;
      if (handle !== null) timers.clearTimeout(handle);
      handle = null;
      setStatus('idle');
    },
    onFix: (cb) => fixE.on(cb),
    onStatus: (cb) => statusE.on(cb),
    onEnd: (cb) => endE.on(cb),
    progress() {
      if (finished) return 1;
      if (!fixes.length || passLength <= 0) return 0;
      const f = fixes[index];
      return f ? (f.t - t0) / passLength : 1;
    },
  };
}
