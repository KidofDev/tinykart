/**
 * Access to the stand mode: the pilot's sharing singleton, and a factory for the guest.
 * Nothing starts by itself; without a backend every entry point is hidden.
 */
import { useSyncExternalStore } from 'react';

import { getSupabaseClient } from '@/services/auth/client';
import { getCloudApi } from '@/services/cloud';
import { getLiveController } from '@/stores/live';

import { createRealtimeChannel, type StandChannel } from './channel';
import { createStandGuest, type StandGuest } from './guest';
import { createSharing, type Sharing, type SharingState } from './sharing';

export * from './channel';
export * from './guest';
export * from './pilot';
export * from './sharing';

let sharing: Sharing | null = null;

export function getSharing(): Sharing {
  if (!sharing) {
    sharing = createSharing({
      cloud: getCloudApi,
      makeChannel: (topic) => {
        const client = getSupabaseClient();
        if (!client) throw new Error('backend not configured');
        return createRealtimeChannel(client, topic);
      },
      live: () => getLiveController(),
    });
  }
  return sharing;
}

/** Tests: inject a sharing (null resets). */
export function setSharing(s: Sharing | null): void {
  sharing = s;
}

export function useSharingState(): SharingState {
  const s = getSharing();
  return useSyncExternalStore(s.subscribe, s.getState, s.getState);
}

export function createGuestFor(topic: string): { guest: StandGuest; channel: StandChannel } {
  const client = getSupabaseClient();
  if (!client) throw new Error('backend not configured');
  const channel = createRealtimeChannel(client, topic);
  return { guest: createStandGuest({ channel }), channel };
}
