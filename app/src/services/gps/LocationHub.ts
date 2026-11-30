/**
 * LocationHub (contract in ../contracts.ts): picks the best source and puts every fix on
 * one monotonic session clock.
 *
 * Source policy (`preferred` = 'kartbox', the default):
 *  - KartBox is started first and is active as soon as it delivers a valid fix.
 *  - After `fallbackAfterMs` (2 s) without a KartBox fix, the phone GPS is started (if not
 *    already running) and becomes active: automatic fallback.
 *  - The first KartBox fix switches back immediately. The phone keeps running as a warm
 *    standby for `phoneHoldMs` (30 s) of uninterrupted KartBox fixes, then is stopped to
 *    save battery.
 *  - `preferred: 'phone'` uses the phone only; `replay` uses the replay only.
 *  - `background: true` (user setting « Continuer écran éteint ») is passed to every source:
 *    phone background updates / KartBox keep-alive foreground service. Without it nothing
 *    runs in the background.
 *
 * Session clock: every source keeps its own time base (KartBox: ItowClock, phone: epoch ms,
 * replay: recorded t). The first source of the session is used as is (offset 0). On every
 * switch the new source gets an offset so its first fix lands at
 * `lastT + max(1, wall-clock time since lastT was emitted)`; fixes that would not move the
 * clock forward are dropped. `t` therefore never goes backwards and gaps keep their real
 * duration.
 */
import type { GpsFix, GpsSourceKind, ImuSample } from '@chrono/timing-core';

import type {
  GpsProvider,
  GpsSourceStatus,
  LocationHub,
  ReplaySource,
  Unsubscribe,
} from '../contracts';
import { createEmitter, every, realTimers, type Timers } from './util';

export interface LocationHubOptions {
  /** KartBox provider (`client.asGpsProvider()`); absent ⇒ phone only. */
  kartbox?: GpsProvider | (() => GpsProvider | null);
  phone?: GpsProvider | (() => GpsProvider | null);
  replay?: (src: ReplaySource) => GpsProvider;
  timers?: Timers;
  fallbackAfterMs?: number;
  phoneHoldMs?: number;
  /** Supervision period (default 250 ms). */
  checkEveryMs?: number;
}

export interface HubSnapshot {
  running: boolean;
  /** source whose fixes are currently forwarded (null before the first fix) */
  active: GpsSourceKind | null;
  /** true while the phone stands in for a KartBox that went silent */
  fallback: boolean;
  /** times the phone took over in auto mode (box silent or absent) since start */
  fallbackCount: number;
  status: GpsSourceStatus;
  sources: Partial<Record<GpsSourceKind, GpsSourceStatus>>;
}

export interface LocationHubImpl extends LocationHub {
  getSnapshot(): HubSnapshot;
  subscribe(cb: (s: HubSnapshot) => void): Unsubscribe;
}

const idleStatus = (kind: GpsSourceKind): GpsSourceStatus => ({
  kind,
  state: 'idle',
  rateHz: 0,
  quality: 'none',
  hAcc: null,
  sats: null,
  lostFrames: 0,
});

const resolve = (p: GpsProvider | (() => GpsProvider | null) | undefined): GpsProvider | null =>
  typeof p === 'function' ? p() : (p ?? null);

interface Slot {
  provider: GpsProvider;
  subs: Unsubscribe[];
  running: boolean;
  status: GpsSourceStatus;
  /** session t = source t + offset (recomputed each time the source becomes active) */
  offset: number;
  lastFixAt: number;
}

export function createLocationHub(opts: LocationHubOptions = {}): LocationHubImpl {
  const timers = opts.timers ?? realTimers;
  const fallbackAfterMs = opts.fallbackAfterMs ?? 2000;
  const phoneHoldMs = opts.phoneHoldMs ?? 30000;
  const checkEveryMs = opts.checkEveryMs ?? 250;

  const fixE = createEmitter<GpsFix>();
  const imuE = createEmitter<ImuSample>();
  const statusE = createEmitter<GpsSourceStatus>();
  const snapE = createEmitter<HubSnapshot>();

  const slots = new Map<GpsSourceKind, Slot>();
  let running = false;
  let mode: 'auto' | 'phone' | 'replay' = 'auto';
  let background = false;
  let active: GpsSourceKind | null = null;
  let fallbackCount = 0;
  let startedAt = 0;
  /** KartBox fixes uninterrupted since (for stopping the standby phone) */
  let kartboxStableSince = -Infinity;
  let lastT = -Infinity;
  let lastEmitAt = -Infinity;
  let stopSupervisor: (() => void) | null = null;
  let snap: HubSnapshot = {
    running: false,
    active: null,
    fallback: false,
    fallbackCount: 0,
    status: idleStatus('kartbox'),
    sources: {},
  };

  const primaryKind = (): GpsSourceKind =>
    mode === 'replay' ? 'replay' : mode === 'phone' ? 'phone' : 'kartbox';

  const currentStatus = (): GpsSourceStatus => {
    const kind = active ?? primaryKind();
    return slots.get(kind)?.status ?? idleStatus(kind);
  };

  const publish = () => {
    const status = running ? currentStatus() : idleStatus(active ?? primaryKind());
    const sources: HubSnapshot['sources'] = {};
    for (const [k, s] of slots) sources[k] = s.status;
    const statusChanged = status !== snap.status;
    snap = {
      running,
      active,
      fallback: mode === 'auto' && active === 'phone',
      fallbackCount,
      status,
      sources,
    };
    snapE.emit(snap);
    if (statusChanged) statusE.emit(status);
  };

  const setActive = (kind: GpsSourceKind | null) => {
    if (active === kind) return;
    if (kind === 'phone' && mode === 'auto') fallbackCount++;
    active = kind;
    const slot = kind ? slots.get(kind) : undefined;
    if (slot && lastT > -Infinity) slot.offset = NaN; // recomputed on its next fix
    publish();
  };

  const toSession = (slot: Slot, t: number): number | null => {
    if (Number.isNaN(slot.offset)) {
      const now = timers.now();
      const gap = Math.max(1, Math.round(now - lastEmitAt));
      slot.offset = lastT + gap - t;
    }
    const out = t + slot.offset;
    return out > lastT ? out : null;
  };

  const onFix = (kind: GpsSourceKind) => (fix: GpsFix) => {
    const slot = slots.get(kind);
    if (!running || !slot) return;
    const now = timers.now();
    slot.lastFixAt = now;
    if (kind === 'kartbox' && mode === 'auto') {
      if (active !== 'kartbox') {
        kartboxStableSince = now;
        setActive('kartbox');
      }
    } else if (kind === 'phone' && active === null && mode !== 'replay') {
      // nothing better yet: in auto mode only once the fallback delay has elapsed
      if (mode === 'phone' || now - startedAt >= fallbackAfterMs) setActive('phone');
    } else if (kind === 'replay' && active === null) {
      setActive('replay');
    }
    if (active !== kind) return;
    const t = toSession(slot, fix.t);
    if (t === null) return;
    lastT = t;
    lastEmitAt = now;
    fixE.emit(t === fix.t ? fix : { ...fix, t });
  };

  const onImu = (kind: GpsSourceKind) => (s: ImuSample) => {
    const slot = slots.get(kind);
    if (!running || !slot || active !== kind || Number.isNaN(slot.offset)) return;
    imuE.emit(slot.offset === 0 ? s : { ...s, t: s.t + slot.offset });
  };

  const onSourceStatus = (kind: GpsSourceKind) => (s: GpsSourceStatus) => {
    const slot = slots.get(kind);
    if (!slot) return;
    slot.status = s;
    publish();
  };

  const add = (kind: GpsSourceKind, provider: GpsProvider | null) => {
    if (!provider) return;
    slots.set(kind, {
      provider,
      subs: [],
      running: false,
      status: idleStatus(kind),
      offset: 0,
      lastFixAt: -Infinity,
    });
  };

  const startSlot = async (kind: GpsSourceKind) => {
    const slot = slots.get(kind);
    if (!slot || slot.running) return;
    slot.running = true;
    slot.subs = [slot.provider.onFix(onFix(kind)), slot.provider.onStatus(onSourceStatus(kind))];
    if (slot.provider.onImu) slot.subs.push(slot.provider.onImu(onImu(kind)));
    try {
      await slot.provider.start({ background });
    } catch (e) {
      slot.status = {
        ...idleStatus(kind),
        state: 'error',
        error: e instanceof Error ? e.message : 'unavailable',
      };
      publish();
    }
  };

  const stopSlot = async (kind: GpsSourceKind) => {
    const slot = slots.get(kind);
    if (!slot || !slot.running) return;
    slot.running = false;
    for (const u of slot.subs) u();
    slot.subs = [];
    slot.lastFixAt = -Infinity;
    try {
      await slot.provider.stop();
    } catch {
      // ignore
    }
    slot.status = idleStatus(kind);
    if (active === kind) setActive(null);
    else publish();
  };

  /** Periodic supervision: fallback, phone standby shutdown. */
  const supervise = () => {
    if (!running || mode !== 'auto') return;
    const now = timers.now();
    const kb = slots.get('kartbox');
    const kbSilentFor = kb ? now - Math.max(kb.lastFixAt, startedAt) : Infinity;
    if (kbSilentFor >= fallbackAfterMs) {
      kartboxStableSince = -Infinity;
      const phone = slots.get('phone');
      if (phone && !phone.running) void startSlot('phone');
      if (active === 'kartbox') {
        // switch now; the phone becomes active with its next fix
        setActive(phone && phone.lastFixAt > -Infinity ? 'phone' : null);
      } else if (active === null && phone && now - phone.lastFixAt < fallbackAfterMs) {
        setActive('phone');
      }
    } else if (
      active === 'kartbox' &&
      slots.get('phone')?.running &&
      now - kartboxStableSince >= phoneHoldMs
    ) {
      void stopSlot('phone');
    }
  };

  const hub: LocationHubImpl = {
    async start(o = {}) {
      if (running) await hub.stop();
      slots.clear();
      mode = o.replay ? 'replay' : o.preferred === 'phone' ? 'phone' : 'auto';
      background = o.background === true && mode !== 'replay';
      if (mode === 'replay' && o.replay) {
        if (!opts.replay) throw new Error('replayUnavailable');
        add('replay', opts.replay(o.replay));
      } else {
        if (mode === 'auto') add('kartbox', resolve(opts.kartbox));
        add('phone', resolve(opts.phone));
        if (mode === 'auto' && !slots.has('kartbox')) mode = 'phone';
      }
      running = true;
      active = null;
      fallbackCount = 0;
      lastT = -Infinity;
      lastEmitAt = -Infinity;
      kartboxStableSince = -Infinity;
      startedAt = timers.now();
      publish();
      if (mode === 'auto') {
        await startSlot('kartbox');
        stopSupervisor = every(timers, checkEveryMs, supervise);
      } else {
        await startSlot(mode);
      }
    },

    async stop() {
      if (!running) return;
      stopSupervisor?.();
      stopSupervisor = null;
      const kinds = [...slots.keys()];
      for (const k of kinds) await stopSlot(k);
      running = false;
      active = null;
      publish();
    },

    onFix: (cb) => fixE.on(cb),
    onImu: (cb) => imuE.on(cb),
    onStatus: (cb) => statusE.on(cb),
    getStatus: () => snap.status,
    getSnapshot: () => snap,
    subscribe: (cb) => snapE.on(cb),
  };
  return hub;
}
