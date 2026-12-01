/**
 * Pilot-side sharing session: creates the stand code (`create_live_session`), opens the private
 * channel, mirrors the live session to the stand and keeps the last command received so the Live
 * screen can show it big. One sharing at a time; stopping ends the server session.
 *
 * Nothing here blocks or slows the timing: all network work is asynchronous and failures only
 * change `connection` / `error`.
 */
import type { CommandMsg } from '@chrono/stand-protocol';

import type { CloudApi, CloudErrorCode } from '@/services/cloud';
import { CloudError, toCloudError } from '@/services/cloud';

import type { ChannelStatus, StandChannel } from './channel';
import { createStandPilot, type LiveSource, type StandPilot } from './pilot';

export interface SharingState {
  status: 'off' | 'starting' | 'on';
  code: string | null;
  expiresAt: string | null;
  connection: ChannelStatus;
  /** latest command from the stand, shown once on the Live screen */
  lastCommand: { id: string; c: CommandMsg['c']; t?: string; at: number } | null;
  error: CloudErrorCode | null;
}

export interface SharingDeps {
  cloud: () => CloudApi | null;
  makeChannel: (topic: string) => StandChannel;
  live: () => LiveSource;
  now?: () => number;
}

export interface Sharing {
  getState(): SharingState;
  subscribe(cb: (s: SharingState) => void): () => void;
  start(opts?: { sessionId?: string | null; trackName?: string | null }): Promise<void>;
  stop(): Promise<void>;
  /** the Live screen has shown the command */
  dismissCommand(id: string): void;
}

const OFF: SharingState = {
  status: 'off',
  code: null,
  expiresAt: null,
  connection: 'idle',
  lastCommand: null,
  error: null,
};

export function createSharing(deps: SharingDeps): Sharing {
  const now = deps.now ?? Date.now;
  const listeners = new Set<(s: SharingState) => void>();
  let state: SharingState = OFF;
  let pilot: StandPilot | null = null;
  let channel: StandChannel | null = null;
  let liveId: string | null = null;
  let starting = false;
  const offs: (() => void)[] = [];

  function set(patch: Partial<SharingState>) {
    state = { ...state, ...patch };
    for (const l of listeners) l(state);
  }

  async function teardown() {
    for (const off of offs.splice(0)) off();
    pilot?.stop();
    pilot = null;
    channel = null;
  }

  return {
    getState: () => state,
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async start(opts) {
      const cloud = deps.cloud();
      if (!cloud) throw new CloudError('auth');
      if (state.status !== 'off' || starting) return;
      starting = true;
      set({ status: 'starting', error: null });
      try {
        const created = await cloud.stand.create(opts?.sessionId ?? null, opts?.trackName ?? null);
        liveId = created.id;
        channel = deps.makeChannel(created.topic);
        pilot = createStandPilot({ channel, live: deps.live(), now });
        offs.push(
          channel.onStatus((s) => set({ connection: s })),
          pilot.onCommand((c) => set({ lastCommand: { id: c.id, c: c.c, t: c.t, at: now() } })),
        );
        pilot.start();
        set({ status: 'on', code: created.code, expiresAt: created.expiresAt });
      } catch (e) {
        await teardown();
        set({ ...OFF, error: toCloudError(e).code });
        throw e;
      } finally {
        starting = false;
      }
    },
    async stop() {
      const id = liveId;
      liveId = null;
      await teardown();
      set({ ...OFF });
      if (id)
        await deps
          .cloud()
          ?.stand.end(id)
          .catch(() => {});
    },
    dismissCommand(id) {
      if (state.lastCommand?.id === id) set({ lastCommand: null });
    },
  };
}
