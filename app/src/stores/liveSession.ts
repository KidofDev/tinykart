/**
 * Live session controller — plain TS, no React.
 * Wires LocationHub → TimingEngine → SessionsRepo (batched writes every second) and
 * exposes a snapshot + timing events to the UI (see `useLiveStore` in ./live.ts).
 *
 * Track resolution:
 *  - track given → timing starts at once;
 *  - otherwise the first accurate fix runs `detectTrack` on the saved tracks;
 *  - no track nearby → "learning" mode: a start line is laid at the first moving fix
 *    (`gateFromHeading`), the first full lap builds the track (`buildTrackFromFixes`),
 *    which is saved and swapped in (the fixes so far are replayed into a fresh engine).
 *
 * Invariant: fixes written to the repo are exactly `engine.getFixes()`, so `Lap.fixRange`
 * indexes the stored fixes.
 */
import {
  buildTrackFromFixes,
  createTimingEngine,
  detectTrack,
  gateFromHeading,
  summarizeSession,
  type GpsFix,
  type GpsSourceKind,
  type ImuSample,
  type Lap,
  type LiveState,
  type SessionSummary,
  type SetupNotes,
  type TimingEngine,
  type TimingEngineOptions,
  type TimingEvent,
  type Track,
} from '@chrono/timing-core';

import type {
  GpsSourceStatus,
  LocationHub,
  ReplaySource,
  SessionsRepo,
  TracksRepo,
  Unsubscribe,
} from '@/services/contracts';

export type LivePhase =
  | 'idle'
  /** hub started, waiting for an accurate fix to pick the track */
  | 'locating'
  /** no known track: waiting to move to lay the start line */
  | 'learning'
  /** timing (before the first crossing `state.running` is false) */
  | 'timing'
  | 'finishing'
  | 'finished'
  | 'error';

export interface LiveSnapshot {
  phase: LivePhase;
  sessionId: string | null;
  track: Track | null;
  /** true while the track comes from the "drive a lap" flow */
  learnt: boolean;
  state: LiveState | null;
  status: GpsSourceStatus;
  laps: Lap[];
  fixCount: number;
  error: string | null;
}

export interface ClockAnchor {
  running: boolean;
  /** lap elapsed at the last fix */
  lapMs: number;
  /** `perfNow()` when that fix arrived */
  at: number;
  /** replay speed (1 live) */
  rate: number;
}

export interface LiveStartOptions {
  track?: Track | null;
  replay?: ReplaySource;
  preferred?: GpsSourceKind;
  engine?: TimingEngineOptions;
  setup?: SetupNotes;
  /** name given to a learnt track */
  learntTrackName?: string;
  /** keep timing with the screen off (user setting, read at each session start) */
  background?: boolean;
  /**
   * Live delta reference: 'record' = personal best lap on the track (from earlier sessions)
   * until the session best is faster; 'session' = session best lap only.
   */
  deltaAgainst?: 'record' | 'session';
}

export interface LiveDeps {
  hub: LocationHub;
  sessions: SessionsRepo;
  tracks: TracksRepo;
  newId: () => string;
  /** wall clock (epoch ms) */
  now?: () => number;
  /** monotonic clock for the UI anchor */
  perfNow?: () => number;
  createEngine?: (opts?: TimingEngineOptions) => TimingEngine;
  flushEveryMs?: number;
}

export interface LiveResult {
  sessionId: string;
  summary: SessionSummary;
  laps: Lap[];
}

const IDLE_STATUS: GpsSourceStatus = {
  kind: 'phone',
  state: 'idle',
  rateHz: 0,
  quality: 'none',
  hAcc: null,
  sats: null,
  lostFrames: 0,
};

/** Minimal speed (m/s) before laying the learning start line. */
export const LEARN_MIN_SPEED = 5;

export interface LiveController {
  start(opts?: LiveStartOptions): Promise<string>;
  /** Ends the session. Returns null when nothing was recorded (session deleted). */
  stop(): Promise<LiveResult | null>;
  /** Abort without saving. */
  cancel(): Promise<void>;
  getSnapshot(): LiveSnapshot;
  getAnchor(): ClockAnchor;
  subscribe(cb: (s: LiveSnapshot) => void): Unsubscribe;
  onEvent(cb: (e: TimingEvent) => void): Unsubscribe;
  /** Flush pending fixes now (also runs every `flushEveryMs`). */
  flush(): Promise<void>;
}

export function createLiveController(deps: LiveDeps): LiveController {
  const now = deps.now ?? (() => Date.now());
  const perfNow = deps.perfNow ?? (() => globalThis.performance?.now?.() ?? Date.now());
  const makeEngine = deps.createEngine ?? createTimingEngine;
  const flushEvery = deps.flushEveryMs ?? 1000;

  const snapListeners = new Set<(s: LiveSnapshot) => void>();
  const eventListeners = new Set<(e: TimingEvent) => void>();

  let snap: LiveSnapshot = {
    phase: 'idle',
    sessionId: null,
    track: null,
    learnt: false,
    state: null,
    status: IDLE_STATUS,
    laps: [],
    fixCount: 0,
    error: null,
  };
  let anchor: ClockAnchor = { running: false, lapMs: 0, at: 0, rate: 1 };

  let engine: TimingEngine | null = null;
  let engineOpts: TimingEngineOptions | undefined;
  let subs: Unsubscribe[] = [];
  let timer: ReturnType<typeof setInterval> | null = null;
  let pending: GpsFix[] = []; // fixes received before the track is known
  let imuPending: ImuSample[] = [];
  let written = 0;
  let writing: Promise<void> = Promise.resolve();
  let startedAt = 0;
  let source: GpsSourceKind = 'phone';
  let setup: SetupNotes = {};
  let learnName = 'Circuit';
  let deltaAgainst: 'record' | 'session' = 'record';
  /** personal record lap on the current track (earlier sessions) */
  let reference: { trackId: string; fixes: readonly GpsFix[]; lap: Lap } | null = null;
  let detecting = false;
  let lastFlush: Promise<void> = Promise.resolve();

  const set = (patch: Partial<LiveSnapshot>) => {
    snap = { ...snap, ...patch };
    for (const l of [...snapListeners]) l(snap);
  };

  const emit = (events: TimingEvent[]) => {
    for (const e of events) for (const l of [...eventListeners]) l(e);
  };

  function refreshFromEngine() {
    if (!engine) return;
    const state = engine.getState();
    anchor = {
      running: state.running,
      lapMs: state.lapElapsedMs,
      at: perfNow(),
      rate: anchor.rate,
    };
    set({ state, laps: engine.getLaps(), fixCount: engine.getFixes().length });
  }

  function applyReference(e: TimingEngine, trackId: string) {
    if (!e.setReferenceLap) return;
    if (deltaAgainst === 'record' && reference && reference.trackId === trackId) {
      e.setReferenceLap({ fixes: reference.fixes, lap: reference.lap }, 'best-of-both');
    } else {
      e.setReferenceLap(null);
    }
  }

  function applyTrack(track: Track, learnt: boolean, replayFixes: readonly GpsFix[]) {
    const e = makeEngine(engineOpts);
    e.setTrack(track);
    if (!learnt) applyReference(e, track.id);
    for (const f of replayFixes) e.push(f);
    engine = e;
    set({ track, learnt, phase: 'timing' });
    refreshFromEngine();
    if (!learnt && deltaAgainst === 'record' && reference?.trackId !== track.id) {
      void loadReference(track);
    }
  }

  /**
   * Loads the personal record of the track: best valid lap of an earlier session timed with
   * the current line geometry (sessions ended before the last edit of the track — line or
   * sectors moved — are ignored). Only the fixes of that lap (+ warm-up) are kept in memory.
   */
  async function loadReference(track: Track) {
    try {
      const ref = await findRecordLap(deps.sessions, track, snap.sessionId);
      if (!ref) return;
      reference = { trackId: track.id, ...ref };
      if (engine && snap.track?.id === track.id && !snap.learnt) {
        applyReference(engine, track.id);
        refreshFromEngine();
      }
    } catch {
      // no reference: the delta falls back to the session best lap
    }
  }

  async function resolveTrack(fix: GpsFix) {
    detecting = true;
    try {
      const all = await deps.tracks.list();
      const found = detectTrack({ lat: fix.lat, lon: fix.lon }, all);
      if (snap.phase !== 'locating') return;
      if (found) {
        const buffered = pending;
        pending = [];
        applyTrack(found, false, buffered);
      } else {
        set({ phase: 'learning' });
        tryLayLearningGate();
      }
    } catch (e) {
      set({ phase: 'learning', error: String(e) });
    } finally {
      detecting = false;
    }
  }

  /** Lays the temporary start line at the first moving fix. */
  function tryLayLearningGate() {
    const idx = pending.findIndex((f) => (f.speed ?? 0) >= LEARN_MIN_SPEED && f.heading != null);
    if (idx < 0) {
      // keep the buffer small while stationary in the pits
      if (pending.length > 600) pending = pending.slice(-600);
      return;
    }
    const f = pending[idx]!;
    const gate = gateFromHeading({ lat: f.lat, lon: f.lon }, f.heading!);
    const t = now();
    const temp: Track = {
      id: deps.newId(),
      name: learnName,
      start: gate,
      direction: 0,
      splits: [],
      source: 'user',
      createdAt: t,
      updatedAt: t,
    };
    const buffered = pending.slice(idx);
    pending = [];
    applyTrack(temp, true, buffered);
  }

  async function completeLearning(lap: Lap) {
    if (!engine || !snap.track) return;
    const temp = snap.track;
    const fixes = engine.getFixes();
    const lapFixes = fixes.slice(lap.fixRange[0], lap.fixRange[1] + 1);
    let built: Track;
    try {
      built = buildTrackFromFixes(lapFixes, { name: temp.name, id: temp.id, now: now() });
    } catch {
      return; // keep timing on the start line only
    }
    // keep the line where the driver crossed it, learn splits & outline from the lap
    const track: Track = {
      ...built,
      start: temp.start,
      direction: engine.getDirection() || built.direction,
      source: 'user',
    };
    await deps.tracks.upsert(track);
    applyTrack(track, true, [...fixes]);
  }

  function onFix(fix: GpsFix) {
    if (snap.phase === 'locating' || snap.phase === 'learning') {
      pending.push(fix);
      if (snap.phase === 'locating') {
        const maxAcc = engineOpts?.maxHAccM ?? 25;
        if (!detecting && (fix.hAcc == null || fix.hAcc <= maxAcc)) void resolveTrack(fix);
      } else {
        tryLayLearningGate();
      }
      return;
    }
    if (snap.phase !== 'timing' || !engine) return;
    const events = engine.push(fix);
    refreshFromEngine();
    if (events.length) {
      emit(events);
      if (snap.learnt && snap.track && snap.track.splits.length === 0) {
        const lapEv = events.find((e) => e.type === 'lap');
        if (lapEv && lapEv.type === 'lap') void completeLearning(lapEv.lap);
      }
    }
  }

  function flush(): Promise<void> {
    const id = snap.sessionId;
    if (!id) return writing;
    const run = writing.then(async () => {
      if (engine) {
        const fixes = engine.getFixes();
        if (fixes.length > written) {
          const from = written;
          const batch = fixes.slice(from);
          written = fixes.length;
          try {
            await deps.sessions.appendFixes(id, batch);
          } catch (e) {
            written = from; // retried by the next flush
            throw e;
          }
        }
      }
      if (imuPending.length) {
        const batch = imuPending;
        imuPending = [];
        try {
          await deps.sessions.appendImu(id, batch);
        } catch (e) {
          imuPending = [...batch, ...imuPending];
          throw e;
        }
      }
    });
    writing = run.catch(() => {});
    lastFlush = run;
    return writing;
  }

  async function finishSession(id: string): Promise<LiveResult | null> {
    teardown();
    await deps.hub.stop().catch(() => {});
    await flush();
    await lastFlush; // rejects when the last batch could not be written

    const laps = engine?.getLaps() ?? [];
    const track = snap.track;
    if (!engine || engine.getFixes().length === 0) {
      await deps.sessions.remove(id).catch(() => {});
      set({ phase: 'finished' });
      return null;
    }
    if (track && track.direction === 0 && engine.getDirection() !== 0) {
      // learning the direction is not a geometry change: updatedAt is kept (records stay valid)
      const updated: Track = { ...track, direction: engine.getDirection() };
      await deps.tracks.upsert(updated).catch(() => {});
    }
    const base = {
      id,
      trackId: track && (!snap.learnt || track.splits.length > 0) ? track.id : null,
      startedAt,
      endedAt: now(),
      source,
      setup,
      name: null,
      laps,
    };
    let summary: SessionSummary;
    try {
      summary = summarizeSession(base);
    } catch {
      const valid = laps.filter((l) => l.valid);
      summary = {
        id,
        trackId: base.trackId,
        startedAt,
        endedAt: base.endedAt,
        source,
        setup,
        name: null,
        lapCount: laps.length,
        bestLapMs: valid.length ? Math.min(...valid.map((l) => l.timeMs)) : null,
        theoreticalBestMs: snap.state?.theoreticalBestMs ?? null,
        consistency: null,
      };
    }
    await deps.sessions.finish(id, laps, summary);
    set({ phase: 'finished', laps });
    return { sessionId: id, summary, laps };
  }

  function teardown() {
    for (const u of subs) u();
    subs = [];
    if (timer) clearInterval(timer);
    timer = null;
  }

  return {
    async start(opts = {}) {
      if (snap.phase !== 'idle' && snap.phase !== 'finished' && snap.phase !== 'error') {
        throw new Error('session already running');
      }
      engine = null;
      engineOpts = opts.engine;
      deltaAgainst = opts.deltaAgainst ?? 'record';
      reference = null;
      pending = [];
      imuPending = [];
      written = 0;
      writing = Promise.resolve();
      setup = opts.setup ?? {};
      learnName = opts.learntTrackName ?? 'Circuit';
      startedAt = now();
      source = opts.replay ? 'replay' : (opts.preferred ?? 'phone');
      anchor = { running: false, lapMs: 0, at: perfNow(), rate: opts.replay?.speed ?? 1 };
      const sessionId = deps.newId();
      snap = {
        phase: 'locating',
        sessionId,
        track: null,
        learnt: false,
        state: null,
        status: deps.hub.getStatus(),
        laps: [],
        fixCount: 0,
        error: null,
      };
      await deps.sessions
        .create({
          id: sessionId,
          trackId: opts.track?.id ?? null,
          startedAt,
          endedAt: null,
          source,
          lapCount: 0,
          bestLapMs: null,
          theoreticalBestMs: null,
          consistency: null,
          setup,
          name: null,
        })
        .catch((e: unknown) => {
          // nothing was started: leave the controller idle so the screen can simply go back
          snap = { ...snap, phase: 'idle', sessionId: null, error: String(e) };
          throw e;
        });
      if (opts.track) applyTrack(opts.track, false, []);
      else set({});
      subs.push(deps.hub.onFix(onFix));
      subs.push(
        deps.hub.onImu((s) => {
          if (snap.phase === 'timing') imuPending.push(s);
        }),
      );
      subs.push(
        deps.hub.onStatus((s) => {
          if (s.kind !== 'replay' && s.state === 'active') source = s.kind;
          set({ status: s });
        }),
      );
      timer = setInterval(() => void flush(), flushEvery);
      (timer as { unref?: () => void }).unref?.();
      try {
        await deps.hub.start({
          preferred: opts.preferred,
          replay: opts.replay,
          background: opts.background === true,
        });
      } catch (e) {
        set({ error: String(e) });
      }
      return sessionId;
    },

    async stop() {
      const id = snap.sessionId;
      if (!id || snap.phase === 'finishing' || snap.phase === 'finished') return null;
      set({ phase: 'finishing' });
      try {
        return await finishSession(id);
      } catch (e) {
        // keep everything in memory: the UI offers to retry (stop again) or to quit (cancel)
        set({ phase: 'error', error: String(e) });
        throw e;
      }
    },

    async cancel() {
      const id = snap.sessionId;
      teardown();
      await deps.hub.stop().catch(() => {});
      await writing;
      if (id) await deps.sessions.remove(id).catch(() => {});
      engine = null;
      set({ phase: 'idle', sessionId: null, track: null, state: null, laps: [], fixCount: 0 });
    },

    getSnapshot: () => snap,
    getAnchor: () => anchor,
    subscribe(cb) {
      snapListeners.add(cb);
      return () => snapListeners.delete(cb);
    },
    onEvent(cb) {
      eventListeners.add(cb);
      return () => eventListeners.delete(cb);
    },
    flush,
  };
}

/** Fixes kept before the record lap start (engine warm-up for the reference trace). */
export const REFERENCE_WARMUP_MS = 3000;

/**
 * Best valid lap on `track` among finished sessions that ended after the last edit of the
 * track, sliced to that lap's fixes (+ `REFERENCE_WARMUP_MS` before); `lap.fixRange` is
 * re-based on the slice. null when there is none.
 */
export async function findRecordLap(
  sessions: SessionsRepo,
  track: Track,
  excludeSessionId: string | null,
): Promise<{ fixes: GpsFix[]; lap: Lap } | null> {
  const candidates = (await sessions.list({ trackId: track.id }))
    .filter(
      (x) =>
        x.id !== excludeSessionId &&
        x.bestLapMs != null &&
        (x.endedAt ?? x.startedAt) >= track.updatedAt,
    )
    .sort((a, b) => a.bestLapMs! - b.bestLapMs!);
  for (const c of candidates) {
    const session = await sessions.get(c.id);
    const lap = session?.laps
      .filter((l) => l.valid)
      .reduce<Lap | null>((m, l) => (!m || l.timeMs < m.timeMs ? l : m), null);
    if (!lap) continue;
    const all = await sessions.getFixes(c.id);
    if (lap.fixRange[1] >= all.length) continue;
    let from = lap.fixRange[0];
    while (from > 0 && all[from - 1]!.t >= lap.startT - REFERENCE_WARMUP_MS) from--;
    const fixes = all.slice(from, lap.fixRange[1] + 1);
    return {
      fixes,
      lap: { ...lap, fixRange: [lap.fixRange[0] - from, lap.fixRange[1] - from] },
    };
  }
  return null;
}
