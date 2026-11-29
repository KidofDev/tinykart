/** Test doubles for the GPS layer: ItowClock, controllable provider, fake LocationApi. */
import type { GpsFix, GpsSourceKind, ImuSample, ItowClock } from '@chrono/timing-core';

import type { GpsProvider, GpsSourceStatus, Unsubscribe } from '../../contracts';
import type { LocationApi, PhoneLocation } from '../PhoneGpsProvider';
import { createEmitter } from '../util';

const WEEK_MS = 604_800_000;

/**
 * Local stand-in for timing-core's createItowClock (delivered in parallel by `timing`):
 * ms since the first iTOW, handling the weekly rollover.
 */
export function createTestItowClock(): ItowClock {
  let first: number | null = null;
  let lastRaw = 0;
  let weeks = 0;
  return {
    toSession(iTOW) {
      if (first === null) {
        first = iTOW;
        lastRaw = iTOW;
      }
      if (iTOW < lastRaw - WEEK_MS / 2) weeks++;
      lastRaw = iTOW;
      return iTOW + weeks * WEEK_MS - first;
    },
    reset() {
      first = null;
      weeks = 0;
    },
  };
}

export interface ControlledProvider extends GpsProvider {
  running: boolean;
  starts: number;
  stops: number;
  emitFix(f: Partial<GpsFix> & { t: number }): void;
  emitImu(s: ImuSample): void;
  emitStatus(s: Partial<GpsSourceStatus>): void;
  failNextStart?: Error;
}

export function createControlledProvider(kind: GpsSourceKind): ControlledProvider {
  const fixE = createEmitter<GpsFix>();
  const imuE = createEmitter<ImuSample>();
  const statusE = createEmitter<GpsSourceStatus>();
  const p: ControlledProvider = {
    kind,
    running: false,
    starts: 0,
    stops: 0,
    async start() {
      p.starts++;
      if (p.failNextStart) {
        const e = p.failNextStart;
        p.failNextStart = undefined;
        throw e;
      }
      p.running = true;
    },
    async stop() {
      p.stops++;
      p.running = false;
    },
    onFix: (cb): Unsubscribe => fixE.on(cb),
    onImu: (cb): Unsubscribe => imuE.on(cb),
    onStatus: (cb): Unsubscribe => statusE.on(cb),
    emitFix(f) {
      if (!p.running) return;
      fixE.emit({ lat: 45, lon: 4, speed: 10, heading: 0, hAcc: 1, source: kind, ...f });
    },
    emitImu(s) {
      if (p.running) imuE.emit(s);
    },
    emitStatus(s) {
      statusE.emit({
        kind,
        state: 'active',
        rateHz: 25,
        quality: 'good',
        hAcc: 1,
        sats: 18,
        lostFrames: 0,
        ...s,
      });
    },
  };
  return p;
}

export interface FakeLocationApi extends LocationApi {
  foreground: boolean;
  background: boolean;
  mode: 'none' | 'watch' | 'background';
  unsubscribed: number;
  push(l: Partial<PhoneLocation> & { timestamp: number }): void;
  fail(msg: string): void;
}

export function createFakeLocationApi(): FakeLocationApi {
  let cb: ((l: PhoneLocation) => void) | null = null;
  let err: ((m: string) => void) | null = null;
  const api: FakeLocationApi = {
    foreground: true,
    background: false,
    mode: 'none',
    unsubscribed: 0,
    async requestForeground() {
      return api.foreground;
    },
    async hasBackground() {
      return api.background;
    },
    async watch(c, e) {
      cb = c;
      err = e;
      api.mode = 'watch';
      return () => {
        cb = null;
        api.mode = 'none';
        api.unsubscribed++;
      };
    },
    async startBackground(c) {
      cb = c;
      api.mode = 'background';
      return () => {
        cb = null;
        api.mode = 'none';
        api.unsubscribed++;
      };
    },
    push(l) {
      cb?.({
        latitude: 45,
        longitude: 4,
        altitude: 200,
        accuracy: 4,
        heading: 90,
        speed: 12,
        ...l,
      });
    },
    fail(m) {
      err?.(m);
    },
  };
  return api;
}
