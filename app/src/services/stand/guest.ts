/**
 * Guest ("stand") side: follows the pilot's laps and sends short commands (BOX, +2 laps, …).
 *
 *  - the display is STALE after 6 s without a `state` (dimmed values + "connection lost");
 *  - commands are re-sent every 5 s, 3 sends at most, until the pilot's `ack`; after the third
 *    send without acknowledgement the command is shown as "not received";
 *  - at most one command every 2 s;
 *  - only messages from the pilot are read (`state`, `lap`, `ack`, `end`); anything invalid is ignored.
 */
import {
  canSendCommand,
  decode,
  encode,
  isStale,
  newCommandId,
  Outbox,
  SENDERS,
  type Command,
  type CommandMsg,
  type LapMsg,
  type StateMsg,
} from '@chrono/stand-protocol';

import type { ChannelStatus, StandChannel } from './channel';

export type CommandStatus = 'sending' | 'acked' | 'failed';

export interface SentCommand {
  id: string;
  c: Command;
  t?: string;
  status: CommandStatus;
}

export interface GuestView {
  connection: ChannelStatus;
  state: StateMsg | null;
  lastStateAt: number | null;
  /** latest laps first, 20 at most */
  laps: LapMsg[];
  commands: SentCommand[];
  ended: boolean;
  /**
   * More than one device claims to be the pilot. Broadcast does not say who sent a message, so a
   * guest could send fake `state` / `lap` to the others: the display is then flagged (SECURITY A2).
   */
  unverified: boolean;
}

export interface StandGuest {
  start(): void;
  stop(): void;
  getView(): GuestView;
  subscribe(cb: (v: GuestView) => void): () => void;
  /** `false` when refused (rate limit, invalid text, not connected). */
  send(c: Command, text?: string): boolean;
  /** Re-send / give-up pass; the screen calls it every second (also used by tests). */
  tick(): void;
  /** is the display out of date right now? */
  isStale(): boolean;
  /** milliseconds before the next command is allowed (0 = now) */
  cooldownMs(): number;
}

export interface GuestDeps {
  channel: StandChannel;
  now?: () => number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (h: unknown) => void;
}

const MAX_LAPS = 20;
const MAX_LOG = 10;

export function createStandGuest(deps: GuestDeps): StandGuest {
  const { channel } = deps;
  const now = deps.now ?? Date.now;
  const every = deps.setInterval ?? ((fn, t) => setInterval(fn, t));
  const stopEvery =
    deps.clearInterval ?? ((h) => clearInterval(h as ReturnType<typeof setInterval>));
  const outbox = new Outbox();
  const listeners = new Set<(v: GuestView) => void>();
  let view: GuestView = {
    connection: channel.getStatus(),
    state: null,
    lastStateAt: null,
    laps: [],
    commands: [],
    ended: false,
    unverified: false,
  };
  let lastCommandAt: number | null = null;
  let timer: unknown = null;
  const offs: (() => void)[] = [];

  function set(patch: Partial<GuestView>) {
    view = { ...view, ...patch };
    for (const l of listeners) l(view);
  }

  function setStatusOf(id: string, status: CommandStatus) {
    set({ commands: view.commands.map((c) => (c.id === id ? { ...c, status } : c)) });
  }

  function hello() {
    channel.send('hello', encode('hello', {}).payload);
  }

  function onMessage(event: string, payload: unknown) {
    if (event !== 'state' && event !== 'lap' && event !== 'ack' && event !== 'end') return;
    if (SENDERS[event] !== 'driver') return;
    if (event === 'state') {
      const r = decode('state', payload);
      if (r.ok) set({ state: r.value, lastStateAt: now() });
    } else if (event === 'lap') {
      const r = decode('lap', payload);
      if (r.ok)
        set({ laps: [r.value, ...view.laps.filter((l) => l.n !== r.value.n)].slice(0, MAX_LAPS) });
    } else if (event === 'ack') {
      const r = decode('ack', payload);
      if (r.ok && outbox.ack(r.value.id)) setStatusOf(r.value.id, 'acked');
    } else if (decode('end', payload).ok) {
      set({ ended: true });
    }
  }

  const guest: StandGuest = {
    start() {
      if (timer) return;
      channel.track({ role: 'stand' });
      offs.push(
        channel.onMessage(onMessage),
        channel.onPresence(() => {
          const drivers = channel.roles().filter((r) => r === 'driver').length;
          if (drivers > 1 !== view.unverified) set({ unverified: drivers > 1 });
        }),
        channel.onStatus((s) => {
          set({ connection: s });
          if (s === 'connected') {
            hello(); // ask for a fresh `state`, and re-send what was not acknowledged
            for (const c of view.commands) {
              if (c.status === 'sending') channel.send('msg', toMsg(c));
            }
          }
        }),
      );
      channel.open();
      timer = every(() => guest.tick(), 1000);
    },
    stop() {
      if (timer) stopEvery(timer);
      timer = null;
      for (const off of offs.splice(0)) off();
      channel.close();
    },
    getView: () => view,
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    send(c, text) {
      const t = now();
      if (!canSendCommand(lastCommandAt, t) || channel.getStatus() !== 'connected') return false;
      const msg: CommandMsg =
        text === undefined ? { id: newCommandId(), c } : { id: newCommandId(), c, t: text };
      let payload: CommandMsg;
      try {
        payload = encode('msg', msg).payload;
      } catch {
        return false; // invalid text (empty, > 20 characters, control characters)
      }
      lastCommandAt = t;
      outbox.add(payload, t);
      // listed before it leaves: an instant acknowledgement must find it
      set({
        commands: [
          { id: payload.id, c: payload.c, t: payload.t, status: 'sending' as const },
          ...view.commands,
        ].slice(0, MAX_LOG),
      });
      channel.send('msg', payload);
      return true;
    },
    tick() {
      const { resend, failed } = outbox.due(now());
      for (const m of resend) channel.send('msg', m);
      for (const m of failed) setStatusOf(m.id, 'failed');
      // the screen re-renders every second anyway (staleness, cooldown)
      if (resend.length === 0 && failed.length === 0) set({});
    },
    isStale: () => isStale(view.lastStateAt, now()),
    cooldownMs() {
      if (lastCommandAt === null) return 0;
      return Math.max(0, 2000 - (now() - lastCommandAt));
    },
  };

  function toMsg(c: SentCommand): CommandMsg {
    return c.t === undefined ? { id: c.id, c: c.c } : { id: c.id, c: c.c, t: c.t };
  }
  return guest;
}
