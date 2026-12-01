/**
 * Pilot side of the stand mode: mirrors the live session to the stand and relays the commands the
 * stand sends back. The timing itself never depends on this: every send is fire and forget and
 * every failure is silent (docs/backend/STAND.md §4).
 *
 *  - `state` every 2 s on track, every 30 s when stopped, and at once on `hello`;
 *  - `lap` at each finished lap; `end` when sharing stops;
 *  - `msg` from the stand → de-duplicated (32 last ids), acknowledged (`ack`), shown once.
 */
import {
  Dedup,
  decode,
  encode,
  lapMessage,
  MAX_MS,
  SENDERS,
  shouldSendState,
  type CommandMsg,
  type StateMsg,
} from '@chrono/stand-protocol';
import type { TimingEvent } from '@chrono/timing-core';

import type { ClockAnchor, LiveSnapshot } from '@/stores/liveSession';

import type { StandChannel } from './channel';

/** What the pilot needs from the live controller. */
export interface LiveSource {
  getSnapshot(): LiveSnapshot;
  getAnchor(): ClockAnchor;
  onEvent(cb: (e: TimingEvent) => void): () => void;
}

export interface PilotDeps {
  channel: StandChannel;
  live: LiveSource;
  now?: () => number;
  perfNow?: () => number;
  /** poll period of the state timer (default 1 s) */
  tickMs?: number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (h: unknown) => void;
  /** the `end` message needs a moment to leave before the channel is closed (default 500 ms) */
  closeDelayMs?: number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
}

export interface StandPilot {
  start(): void;
  stop(): void;
  /** a NEW command from the stand (a repeated one is acknowledged but not delivered again) */
  onCommand(cb: (c: CommandMsg) => void): () => void;
}

const ms = (v: number | null | undefined): number | null =>
  v == null || !Number.isFinite(v) ? null : Math.min(MAX_MS, Math.max(1, Math.round(v)));

/** The `state` message for the current live snapshot. Pure given its inputs. */
export function buildState(snap: LiveSnapshot, anchor: ClockAnchor, perfNow: number): StateMsg {
  const timing = snap.phase === 'timing' && anchor.running;
  const valid = snap.laps.filter((l) => l.valid);
  const best = valid.length ? Math.min(...valid.map((l) => l.timeMs)) : null;
  const lastLap = snap.laps[snap.laps.length - 1];
  const elapsed = timing ? anchor.lapMs + (perfNow - anchor.at) * anchor.rate : 0;
  return {
    n: snap.phase === 'timing' || snap.phase === 'finishing' ? snap.laps.length + 1 : 0,
    el: Math.min(MAX_MS, Math.max(0, Math.round(elapsed))),
    last: ms(lastLap?.timeMs),
    best: ms(best),
    run: timing ? 1 : 0,
  };
}

export function createStandPilot(deps: PilotDeps): StandPilot {
  const { channel, live } = deps;
  const now = deps.now ?? Date.now;
  const perfNow = deps.perfNow ?? (() => globalThis.performance?.now?.() ?? Date.now());
  const every = deps.setInterval ?? ((fn, t) => setInterval(fn, t));
  const stopEvery =
    deps.clearInterval ?? ((h) => clearInterval(h as ReturnType<typeof setInterval>));
  const listeners = new Set<(c: CommandMsg) => void>();
  const dedup = new Dedup();
  let lastStateAt: number | null = null;
  let timer: unknown = null;
  const offs: (() => void)[] = [];
  let running = false;

  function sendState() {
    const st = buildState(live.getSnapshot(), live.getAnchor(), perfNow());
    try {
      channel.send('state', encode('state', st).payload);
      lastStateAt = now();
    } catch {
      // an invalid state is a bug, never a reason to disturb the session
    }
  }

  /** nobody is watching → nothing to send (saves the Free-plan message quota) */
  const watched = () => (channel.others() ?? 1) > 0;

  function tick() {
    const st = live.getSnapshot();
    const isRunning = st.phase === 'timing';
    if (watched() && shouldSendState(lastStateAt, now(), isRunning)) sendState();
  }

  function onMessage(event: string, payload: unknown) {
    if (event !== 'msg' && event !== 'hello') return;
    if (SENDERS[event] !== 'stand') return;
    if (event === 'hello') {
      if (decode('hello', payload).ok) sendState();
      return;
    }
    const r = decode('msg', payload);
    if (!r.ok) return; // invalid → ignored, never an exception
    const msg = r.value;
    channel.send('ack', encode('ack', { id: msg.id }).payload);
    if (!dedup.isNew(msg.id)) return;
    for (const l of listeners) l(msg);
  }

  return {
    start() {
      if (running) return;
      running = true;
      channel.track({ role: 'driver' });
      offs.push(
        channel.onMessage(onMessage),
        channel.onStatus((s) => {
          // back on line: the stand is told where we are without waiting for its `hello`
          if (s === 'connected') sendState();
        }),
        channel.onPresence((n) => {
          if (n > 0) sendState(); // someone just arrived
        }),
        live.onEvent((e) => {
          if (e.type !== 'lap') return;
          try {
            channel.send('lap', encode('lap', lapMessage(e.lap, e.isBest, e.deltaMs)).payload);
          } catch {
            // see above
          }
          sendState();
        }),
      );
      channel.open();
      timer = every(tick, deps.tickMs ?? 1000);
    },
    stop() {
      if (!running) return;
      running = false;
      if (timer) stopEvery(timer);
      timer = null;
      channel.send('end', encode('end', {}).payload);
      for (const off of offs.splice(0)) off();
      (deps.setTimeout ?? ((fn, t) => setTimeout(fn, t)))(
        () => channel.close(),
        deps.closeDelayMs ?? 500,
      );
    },
    onCommand(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}
