/**
 * Phone GPS provider. Highest accuracy, minimal time interval, distanceInterval 0.
 * Background updates (Android foreground service / iOS background mode) are used only while
 * the provider runs — i.e. during an active session — and only when the user already
 * granted background permission; otherwise foreground watching.
 * The platform API is injected (`LocationApi`) so the logic is testable; the default
 * implementation is `expoLocationApi.ts`.
 */
import type { GpsFix } from '@chrono/timing-core';

import type { GpsProvider, GpsSourceStatus, Unsubscribe } from '../contracts';
import { signalQuality } from './quality';
import { createEmitter, createRateMeter, every, realTimers, type Timers } from './util';

/** Platform-neutral copy of expo-location's LocationObject. */
export interface PhoneLocation {
  timestamp: number;
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
}

export interface LocationApi {
  /** Requests (or checks) foreground permission. */
  requestForeground(): Promise<boolean>;
  /** true when background permission is already granted (never prompts). */
  hasBackground(): Promise<boolean>;
  /** Foreground watch. */
  watch(cb: (l: PhoneLocation) => void, onError: (msg: string) => void): Promise<Unsubscribe>;
  /** Background updates through a task + foreground service. */
  startBackground(cb: (l: PhoneLocation) => void): Promise<Unsubscribe>;
}

export interface PhoneProviderOptions {
  api: LocationApi;
  timers?: Timers;
  /** Use background updates when permitted (default true). */
  background?: boolean;
  lostAfterMs?: number;
  statusEveryMs?: number;
  minSpeedForHeading?: number;
}

export function toPhoneFix(l: PhoneLocation, minSpeedForHeading = 1): GpsFix {
  // iOS reports -1 for unknown speed / heading / accuracy
  const speed = l.speed !== null && l.speed >= 0 ? l.speed : null;
  const heading =
    l.heading !== null && l.heading >= 0 && (speed === null || speed >= minSpeedForHeading)
      ? l.heading % 360
      : null;
  return {
    t: l.timestamp,
    lat: l.latitude,
    lon: l.longitude,
    speed,
    heading,
    hAcc: l.accuracy !== null && l.accuracy >= 0 ? l.accuracy : null,
    alt: l.altitude,
    sats: null,
    fixType: null,
    source: 'phone',
  };
}

export function createPhoneGpsProvider(opts: PhoneProviderOptions): GpsProvider & {
  /** 'background' when the foreground service / background mode is in use */
  mode(): 'off' | 'foreground' | 'background';
} {
  const { api } = opts;
  const timers = opts.timers ?? realTimers;
  const lostAfterMs = opts.lostAfterMs ?? 3000;
  const statusEveryMs = opts.statusEveryMs ?? 500;
  const minSpeedForHeading = opts.minSpeedForHeading ?? 1;
  const wantBackground = opts.background ?? true;

  const fixE = createEmitter<GpsFix>();
  const statusE = createEmitter<GpsSourceStatus>();
  const meter = createRateMeter(2000);

  let running = false;
  let generation = 0;
  let unsub: Unsubscribe | null = null;
  let stopTicker: (() => void) | null = null;
  let mode: 'off' | 'foreground' | 'background' = 'off';
  let lastAt = -Infinity;
  let lastT = -Infinity;
  let last: GpsFix | null = null;
  let error: string | undefined;
  let status: GpsSourceStatus = {
    kind: 'phone',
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
    let state: GpsSourceStatus['state'];
    if (error) state = 'error';
    else if (!running) state = 'idle';
    else if (now - lastAt > lostAfterMs) state = last ? 'lost' : 'starting';
    else state = 'active';
    const s: GpsSourceStatus = {
      kind: 'phone',
      state,
      rateHz,
      quality: state === 'active' ? signalQuality('phone', last?.hAcc ?? null, rateHz) : 'none',
      hAcc: last?.hAcc ?? null,
      sats: null,
      lostFrames: 0,
    };
    if (error) s.error = error;
    return s;
  };

  const push = (force = false) => {
    const n = compute();
    const changed =
      n.state !== status.state ||
      n.quality !== status.quality ||
      n.rateHz !== status.rateHz ||
      n.hAcc !== status.hAcc ||
      n.error !== status.error;
    status = n;
    if (changed || force) statusE.emit(status);
  };

  const onLocation = (gen: number) => (l: PhoneLocation) => {
    if (!running || gen !== generation) return;
    const fix = toPhoneFix(l, minSpeedForHeading);
    if (fix.t <= lastT) return; // duplicates / out of order (background batches)
    lastT = fix.t;
    const now = timers.now();
    const wasActive = status.state === 'active';
    lastAt = now;
    last = fix;
    meter.push(now);
    fixE.emit(fix);
    if (!wasActive) push();
  };

  return {
    kind: 'phone',
    mode: () => mode,
    async start() {
      if (running) return;
      running = true;
      const gen = ++generation;
      error = undefined;
      last = null;
      lastAt = -Infinity;
      lastT = -Infinity;
      meter.reset();
      status = { ...status, state: 'starting' };
      push(true);
      stopTicker = every(timers, statusEveryMs, () => push());
      try {
        if (!(await api.requestForeground())) throw new Error('permissionDenied');
        const bg = wantBackground && (await api.hasBackground());
        const u = bg
          ? await api.startBackground(onLocation(gen))
          : await api.watch(onLocation(gen), (msg) => {
              error = msg || 'unavailable';
              push();
            });
        if (gen !== generation || !running) {
          u();
          return;
        }
        unsub = u;
        mode = bg ? 'background' : 'foreground';
      } catch (e) {
        error = e instanceof Error ? e.message : 'unavailable';
        push();
      }
    },
    async stop() {
      if (!running) return;
      running = false;
      generation++;
      unsub?.();
      unsub = null;
      mode = 'off';
      stopTicker?.();
      stopTicker = null;
      error = undefined;
      push(true);
    },
    onFix: (cb) => fixE.on(cb),
    onStatus: (cb) => statusE.on(cb),
  };
}
