/**
 * TEMPORARY fake hardware services (LocationHub, KartBoxClient) until the `hardware`
 * implementations are merged. The hub supports replay (simulator); real sources are inert.
 */
import type { GpsFix, ImuSample } from '@chrono/timing-core';

import type {
  GpsProvider,
  GpsSourceStatus,
  KartBoxClient,
  LocationHub,
  ReplaySource,
  Unsubscribe,
} from '@/services/contracts';

type Listener<T> = (v: T) => void;

function emitter<T>() {
  const ls = new Set<Listener<T>>();
  return {
    on(cb: Listener<T>): Unsubscribe {
      ls.add(cb);
      return () => ls.delete(cb);
    },
    emit(v: T) {
      for (const l of [...ls]) l(v);
    },
  };
}

const idleStatus: GpsSourceStatus = {
  kind: 'phone',
  state: 'idle',
  rateHz: 0,
  quality: 'none',
  hAcc: null,
  sats: null,
  lostFrames: 0,
};

export function createFakeHub(clock: () => number = () => Date.now()): LocationHub {
  const fixE = emitter<GpsFix>();
  const imuE = emitter<ImuSample>();
  const statusE = emitter<GpsSourceStatus>();
  let status = idleStatus;
  let timer: ReturnType<typeof setInterval> | null = null;

  const setStatus = (s: GpsSourceStatus) => {
    status = s;
    statusE.emit(s);
  };

  function runReplay(r: ReplaySource) {
    const fixes = r.fixes;
    if (fixes.length === 0) return;
    const first = fixes[0]!.t;
    const span = fixes[fixes.length - 1]!.t - first;
    const hz = fixes.length > 1 ? (fixes.length - 1) / Math.max(span / 1000, 0.001) : 1;
    let i = 0;
    let loopOffset = 0;
    let startWall = clock();
    setStatus({
      kind: 'replay',
      state: 'active',
      rateHz: Math.round(hz),
      quality: 'good',
      hAcc: fixes[0]!.hAcc,
      sats: fixes[0]!.sats ?? null,
      lostFrames: 0,
    });
    timer = setInterval(() => {
      const virtual = first + (clock() - startWall) * r.speed;
      while (i < fixes.length && fixes[i]!.t <= virtual) {
        const f = fixes[i]!;
        fixE.emit({ ...f, t: f.t + loopOffset });
        i++;
      }
      if (i >= fixes.length) {
        if (r.loop) {
          loopOffset += span + 1000 / hz;
          i = 0;
          startWall = clock();
        } else {
          if (timer) clearInterval(timer);
          timer = null;
          setStatus({ ...status, state: 'idle', rateHz: 0 });
        }
      }
    }, 16);
  }

  return {
    async start(opts) {
      if (timer) clearInterval(timer);
      timer = null;
      if (opts?.replay) runReplay(opts.replay);
      else
        setStatus({
          ...idleStatus,
          kind: opts?.preferred ?? 'phone',
          state: 'lost',
          error: 'hardware services not merged yet',
        });
    },
    async stop() {
      if (timer) clearInterval(timer);
      timer = null;
      setStatus(idleStatus);
    },
    onFix: fixE.on,
    onImu: imuE.on,
    onStatus: statusE.on,
    getStatus: () => status,
  };
}

export function createFakeKartBox(): KartBoxClient {
  const provider: GpsProvider = {
    kind: 'kartbox',
    start: async () => {},
    stop: async () => {},
    onFix: () => () => {},
    onStatus: () => () => {},
  };
  return {
    ensureReady: async () => true,
    scan: (_onFound, timeoutMs = 10000) => {
      const t = setTimeout(() => {}, timeoutMs);
      return () => clearTimeout(t);
    },
    connect: async () => null,
    disconnect: async () => {},
    isConnected: () => false,
    getPairedId: async () => null,
    forget: async () => {},
    setRate: async () => {},
    setImu: async () => {},
    onStatus: () => () => {},
    onConnection: () => () => {},
    asGpsProvider: () => provider,
  };
}
