/**
 * React bridge of the live controller: one controller per app, its snapshot mirrored
 * into a zustand store (throttled to ~10 Hz — the running clock uses `getAnchor()` +
 * Reanimated, not this store).
 */
import { create } from 'zustand';

import { getServices } from '@/services/registry';
import type { ReplaySource } from '@/services/contracts';

import { createLiveController, type LiveController, type LiveSnapshot } from './liveSession';

let controller: LiveController | null = null;

export function getLiveController(): LiveController {
  if (!controller) {
    const s = getServices();
    controller = createLiveController({
      hub: s.hub,
      sessions: s.repos.sessions,
      tracks: s.repos.tracks,
      newId: s.newId,
    });
    bridge(controller);
  }
  return controller;
}

/** Tests / integration. */
export function setLiveController(c: LiveController | null): void {
  controller = c;
  if (c) bridge(c);
}

interface LiveStore {
  snapshot: LiveSnapshot | null;
}

export const useLiveStore = create<LiveStore>(() => ({ snapshot: null }));

function bridge(c: LiveController) {
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const push = () => {
    timer = null;
    last = Date.now();
    useLiveStore.setState({ snapshot: c.getSnapshot() });
  };
  useLiveStore.setState({ snapshot: c.getSnapshot() });
  c.subscribe((s) => {
    // phase changes are pushed at once, value updates throttled
    const prev = useLiveStore.getState().snapshot;
    if (!prev || prev.phase !== s.phase || prev.laps.length !== s.laps.length) return push();
    if (timer) return;
    const wait = Math.max(0, 100 - (Date.now() - last));
    timer = setTimeout(push, wait);
  });
}

/** Replay handed from the simulator to the live screen (arrays can't go in route params). */
let pendingReplay: ReplaySource | null = null;
export function setPendingReplay(r: ReplaySource | null): void {
  pendingReplay = r;
}
export function takePendingReplay(): ReplaySource | null {
  const r = pendingReplay;
  pendingReplay = null;
  return r;
}
