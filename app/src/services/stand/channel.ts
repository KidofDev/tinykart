/**
 * Transport of the stand mode (docs/backend/STAND.md): a PRIVATE Supabase Realtime Broadcast
 * channel `stand:<live_session_id>`. This file hides Supabase behind a small interface so the pilot
 * and guest logic are tested with an in-memory channel.
 *
 * Reconnection: after `CLOSED` / `CHANNEL_ERROR` / `TIMED_OUT`, new attempt after `backoffMs`
 * (1, 2, 4, 8, 15 s, ±25 %); the auth token is refreshed first; if the server still refuses once
 * the token is fresh, the channel reports `denied` (session ended, expired or access removed).
 */
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

import { backoffMs } from '@chrono/stand-protocol';

export type ChannelStatus = 'idle' | 'connecting' | 'connected' | 'down' | 'denied';

export interface StandChannel {
  getStatus(): ChannelStatus;
  open(): void;
  close(): void;
  /** Fire and forget; dropped while the channel is not connected. */
  send(event: string, payload: unknown): void;
  onMessage(cb: (event: string, payload: unknown) => void): () => void;
  onStatus(cb: (s: ChannelStatus) => void): () => void;
  /** Announces this device on the channel (Realtime presence). */
  track(meta: Record<string, unknown>): void;
  /** Number of OTHER devices present, or null when unknown. */
  others(): number | null;
  /** `role` announced by every device present, this one included (A2: who claims to be the pilot). */
  roles(): string[];
  onPresence(cb: (others: number) => void): () => void;
}

export interface RealtimeDeps {
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
  rand?: () => number;
}

export function createRealtimeChannel(
  client: SupabaseClient,
  topic: string,
  deps: RealtimeDeps = {},
): StandChannel {
  const setT = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearT = deps.clearTimeout ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const msgListeners = new Set<(e: string, p: unknown) => void>();
  const statusListeners = new Set<(s: ChannelStatus) => void>();
  const presenceListeners = new Set<(n: number) => void>();
  let status: ChannelStatus = 'idle';
  let ch: RealtimeChannel | null = null;
  let attempt = 0;
  let timer: unknown = null;
  let closed = true;
  let refreshedOnce = false;
  let meta: Record<string, unknown> | null = null;
  let others: number | null = null;
  let roles: string[] = [];
  /** bumps on every (re)connection so late callbacks of an old channel are ignored */
  let gen = 0;

  function setStatus(s: ChannelStatus) {
    if (s === status) return;
    status = s;
    for (const l of statusListeners) l(s);
  }

  function drop() {
    if (!ch) return;
    const old = ch;
    ch = null;
    void client.removeChannel(old).catch(() => {});
  }

  function scheduleReconnect() {
    if (closed || timer) return;
    const wait = backoffMs(attempt++, deps.rand);
    timer = setT(() => {
      timer = null;
      void connect();
    }, wait);
  }

  async function connect() {
    if (closed) return;
    const mine = ++gen;
    setStatus('connecting');
    drop();
    try {
      // fresh token for the private channel (the previous one may have expired)
      await client.realtime.setAuth();
    } catch {
      // keep going: the subscribe below reports the failure
    }
    if (closed || mine !== gen) return;
    const channel = client.channel(topic, {
      config: { private: true, broadcast: { self: false } },
    });
    ch = channel;
    channel.on('broadcast', { event: '*' }, (m: { event: string; payload: unknown }) => {
      if (mine !== gen) return;
      for (const l of msgListeners) l(m.event, m.payload);
    });
    channel.on('presence', { event: 'sync' }, () => {
      if (mine !== gen) return;
      const state = channel.presenceState() as Record<string, { role?: unknown }[]>;
      const total = Object.keys(state).length;
      roles = Object.values(state)
        .flat()
        .map((m) => String(m?.role ?? ''));
      others = Math.max(0, total - (meta ? 1 : 0));
      for (const l of presenceListeners) l(others);
    });
    channel.subscribe((s: string) => {
      if (closed || mine !== gen) return;
      if (s === 'SUBSCRIBED') {
        attempt = 0;
        refreshedOnce = false;
        setStatus('connected');
        if (meta) void channel.track(meta);
        return;
      }
      if (s === 'CLOSED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') {
        if (refreshedOnce && attempt >= 2) {
          // refused with a fresh token twice: ended / expired / access removed
          setStatus('denied');
          drop();
          return;
        }
        setStatus('down');
        void client.auth
          .refreshSession()
          .then(() => {
            refreshedOnce = true;
          })
          .catch(() => {})
          .finally(scheduleReconnect);
      }
    });
  }

  return {
    getStatus: () => status,
    open() {
      if (!closed) return;
      closed = false;
      attempt = 0;
      refreshedOnce = false;
      void connect();
    },
    close() {
      closed = true;
      gen++;
      if (timer) clearT(timer);
      timer = null;
      drop();
      setStatus('idle');
    },
    send(event, payload) {
      if (status !== 'connected' || !ch) return;
      void ch.send({ type: 'broadcast', event, payload }).catch(() => {});
    },
    onMessage(cb) {
      msgListeners.add(cb);
      return () => msgListeners.delete(cb);
    },
    onStatus(cb) {
      statusListeners.add(cb);
      return () => statusListeners.delete(cb);
    },
    track(m) {
      meta = m;
      if (status === 'connected' && ch) void ch.track(m);
    },
    others: () => others,
    roles: () => roles,
    onPresence(cb) {
      presenceListeners.add(cb);
      return () => presenceListeners.delete(cb);
    },
  };
}
