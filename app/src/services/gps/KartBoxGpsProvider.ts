/**
 * GpsProvider fed by the KartBox client. Time = GPS iTOW converted by an ItowClock
 * (timing-core) — never the BLE receive time, so Bluetooth latency does not touch lap times.
 * Frames without a valid fix (fixType < 2 or !gnssFixOK) update the status but emit no fix.
 *
 * Screen locked: with `start({ background: true })` the provider asks `keepAlive()` for a
 * way to keep the process running for the whole session (Android: low-power background
 * location carrying a foreground service, see ./expoLocationApi.ts). When that is refused
 * (no background permission, OS refusal) the status carries `error: 'backgroundUnavailable'`
 * while the box keeps working in the foreground.
 */
import type { ImuFrame, PositionFrame } from '@chrono/kartbox-protocol';
import { createSeqTracker } from '@chrono/kartbox-protocol';
import { createItowClock, type GpsFix, type ImuSample, type ItowClock } from '@chrono/timing-core';

import type { GpsProvider, GpsSourceStatus, GpsStartOptions, Unsubscribe } from '../contracts';
import { signalQuality } from './quality';
import {
  BACKGROUND_UNAVAILABLE,
  createEmitter,
  createRateMeter,
  every,
  realTimers,
  type Timers,
} from './util';

/** What the provider needs from the client (KartBoxClientImpl satisfies it). */
export interface KartBoxFrameSource {
  isConnected(): boolean;
  onPosition(cb: (f: PositionFrame) => void): Unsubscribe;
  onImuFrame(cb: (f: ImuFrame) => void): Unsubscribe;
  onConnection(cb: (connected: boolean) => void): Unsubscribe;
}

export interface KartBoxProviderOptions {
  timers?: Timers;
  /** Defaults to timing-core's createItowClock. */
  clockFactory?: () => ItowClock;
  /** No frame for this long ⇒ state 'lost' (default 2000 ms). */
  lostAfterMs?: number;
  /** Status push period while running (default 500 ms). */
  statusEveryMs?: number;
  /** Heading is only meaningful when moving (default 1 m/s, as in the PWA). */
  minSpeedForHeading?: number;
  /** Keeps the process alive screen-locked (resolves null when not permitted). */
  keepAlive?: () => Promise<Unsubscribe | null>;
}

export { BACKGROUND_UNAVAILABLE } from './util';

export function createKartBoxGpsProvider(
  source: KartBoxFrameSource,
  opts: KartBoxProviderOptions = {},
): GpsProvider {
  const timers = opts.timers ?? realTimers;
  const clockFactory = opts.clockFactory ?? createItowClock;
  const lostAfterMs = opts.lostAfterMs ?? 2000;
  const statusEveryMs = opts.statusEveryMs ?? 500;
  const minSpeedForHeading = opts.minSpeedForHeading ?? 1;

  const fixE = createEmitter<GpsFix>();
  const imuE = createEmitter<ImuSample>();
  const statusE = createEmitter<GpsSourceStatus>();
  const seq = createSeqTracker();
  const meter = createRateMeter(2000);

  let clock: ItowClock | null = null;
  let running = false;
  let subs: Unsubscribe[] = [];
  let stopTicker: (() => void) | null = null;
  let lastFrameAt = -Infinity;
  /** frames lost before the last (re)connection (the tracker is reset on each one) */
  let lostBase = 0;
  let last: PositionFrame | null = null;
  let generation = 0;
  let releaseKeepAlive: Unsubscribe | null = null;
  let keepAliveFailed = false;
  let status: GpsSourceStatus = {
    kind: 'kartbox',
    state: 'idle',
    rateHz: 0,
    quality: 'none',
    hAcc: null,
    sats: null,
    lostFrames: 0,
  };

  const compute = (): GpsSourceStatus => {
    const now = timers.now();
    const rateHz = meter.rate(now);
    let state: GpsSourceStatus['state'] = status.state;
    if (!running) state = 'idle';
    else if (!source.isConnected()) state = 'lost';
    else if (now - lastFrameAt > lostAfterMs) state = last ? 'lost' : 'starting';
    else state = 'active';
    const hAcc = last ? last.hAcc : null;
    const s: GpsSourceStatus = {
      kind: 'kartbox',
      state,
      rateHz,
      quality: state === 'active' ? signalQuality('kartbox', hAcc, rateHz) : 'none',
      hAcc,
      sats: last ? last.sats : null,
      lostFrames: lostBase + seq.lost(),
    };
    if (running && keepAliveFailed) s.error = BACKGROUND_UNAVAILABLE;
    return s;
  };

  const push = (force = false) => {
    const next = compute();
    const changed =
      next.state !== status.state ||
      next.quality !== status.quality ||
      next.rateHz !== status.rateHz ||
      next.hAcc !== status.hAcc ||
      next.sats !== status.sats ||
      next.lostFrames !== status.lostFrames ||
      next.error !== status.error;
    status = next;
    if (changed || force) statusE.emit(status);
  };

  const onPosition = (f: PositionFrame) => {
    if (!running || !clock) return;
    const now = timers.now();
    const wasActive = status.state === 'active';
    lastFrameAt = now;
    last = f;
    const gap = seq.push(f.seq);
    if (f.fixType >= 2 && f.fixOk) {
      meter.push(now);
      fixE.emit({
        t: clock.toSession(f.iTOW),
        lat: f.lat,
        lon: f.lon,
        speed: f.speed,
        heading: f.speed >= minSpeedForHeading ? f.heading : null,
        hAcc: f.hAcc,
        sats: f.sats,
        fixType: f.fixType,
        source: 'kartbox',
      });
    }
    if (!wasActive || gap > 0) push();
  };

  const onImu = (f: ImuFrame) => {
    if (!running || !clock) return;
    imuE.emit({
      t: clock.toSession(f.iTOW),
      ax: f.ax,
      ay: f.ay,
      az: f.az,
      gx: f.gx,
      gy: f.gy,
      gz: f.gz,
    });
  };

  const onConnection = (connected: boolean) => {
    if (!running) return;
    // the box restarts its seq counter after a reboot; iTOW stays valid (GPS time)
    lostBase += seq.lost();
    seq.reset();
    if (!connected) lastFrameAt = -Infinity;
    push();
  };

  return {
    kind: 'kartbox',
    async start(startOpts?: GpsStartOptions) {
      if (running) return;
      running = true;
      const gen = ++generation;
      keepAliveFailed = false;
      clock = clockFactory();
      seq.reset();
      lostBase = 0;
      meter.reset();
      last = null;
      lastFrameAt = -Infinity;
      status = { ...status, state: 'starting', lostFrames: 0 };
      subs = [
        source.onPosition(onPosition),
        source.onImuFrame(onImu),
        source.onConnection(onConnection),
      ];
      stopTicker = every(timers, statusEveryMs, () => push());
      push(true);
      if (startOpts?.background === true && opts.keepAlive) {
        let release: Unsubscribe | null = null;
        try {
          release = await opts.keepAlive();
        } catch {
          release = null;
        }
        if (gen !== generation || !running) {
          release?.();
          return;
        }
        releaseKeepAlive = release;
        keepAliveFailed = release === null;
        push();
      }
    },
    async stop() {
      if (!running) return;
      running = false;
      generation++;
      releaseKeepAlive?.();
      releaseKeepAlive = null;
      keepAliveFailed = false;
      for (const u of subs) u();
      subs = [];
      stopTicker?.();
      stopTicker = null;
      clock = null;
      push(true);
    },
    onFix: (cb) => fixE.on(cb),
    onImu: (cb) => imuE.on(cb),
    onStatus: (cb) => statusE.on(cb),
  };
}
