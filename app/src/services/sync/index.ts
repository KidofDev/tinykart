/**
 * SEAM (lead) — SyncService access. Supabase engine when the backend is configured in the build,
 * disabled service otherwise (app fully offline, no network call). See README.md.
 */
import * as traceFormat from '@chrono/trace-format';
import * as Network from 'expo-network';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { createSettingsRepo, getDatabase, setDirtyListener } from '@/data';
import { getAuthService } from '@/services/auth';
import { getSupabaseClient } from '@/services/auth/client';
import type { SyncService, SyncStatus } from '@/services/contracts';
import { writeCacheFile } from '@/services/export/fs';
import { useSettingsStore } from '@/stores/settings';

import { createSupabaseSyncBackend } from './backend';
import { createSyncEngine, type SupabaseSyncService, type SyncHost } from './engine';
import { resetSyncState } from './local';
import { createCkt1Codec, getTraceCodec, setTraceCodec } from './traces';

export { SyncError } from './engine';

export function createDisabledSyncService(): SyncService {
  const status: SyncStatus = { state: 'disabled', lastSyncedAt: null, pending: 0 };
  return {
    getStatus: () => status,
    onStatus: () => () => {},
    markDirty: () => {},
    syncNow: () => Promise.resolve(),
    localOnlyCount: () => Promise.resolve({ sessions: 0, tracks: 0 }),
    importLocal: () => Promise.resolve({ sessions: 0, tracks: 0 }),
    exportMyData: () => Promise.reject(new Error('sync disabled')),
    start: () => {},
    stop: () => {},
  };
}

/**
 * "Is a Live session running?" — registered by `useAccountBoot` (features/auth), which may import
 * the live store. Until then the answer is "yes": nothing syncs before the app is wired.
 */
let liveProbe: () => boolean = () => true;
export function setLiveActiveProbe(fn: () => boolean): void {
  liveProbe = fn;
}

let applyingProfile = false;

function createDefaultHost(): SyncHost {
  const settingsRepo = createSettingsRepo(getDatabase);
  return {
    isLiveActive: () => liveProbe(),
    getProfile() {
      const { settings, hydrated } = useSettingsStore.getState();
      if (!hydrated) return null;
      return { profile: settings.profile, units: settings.units };
    },
    async applyProfile(p) {
      applyingProfile = true;
      try {
        await useSettingsStore
          .getState()
          .update(settingsRepo, { profile: p.profile, units: p.units });
      } finally {
        applyingProfile = false;
      }
    },
    onAppState(cb) {
      const sub = AppState.addEventListener('change', cb);
      return () => sub.remove();
    },
    onProfileChange(cb) {
      return useSettingsStore.subscribe((s, prev) => {
        if (applyingProfile || !s.hydrated || !prev.hydrated) return;
        if (s.settings.profile.updatedAt !== prev.settings.profile.updatedAt) cb();
      });
    },
    async isUnmetered() {
      try {
        const s = await Network.getNetworkStateAsync();
        return s.type !== Network.NetworkStateType.CELLULAR;
      } catch {
        return true; // unknown: do not block the traces for ever
      }
    },
    writeFile: writeCacheFile,
    setDirtyListener,
  };
}

function createDefaultSyncService(): SyncService {
  const client = getSupabaseClient();
  if (!client) return createDisabledSyncService();
  if (!getTraceCodec()) setTraceCodec(createCkt1Codec(traceFormat));
  return createSyncEngine({
    getDb: getDatabase,
    backend: createSupabaseSyncBackend(client),
    auth: getAuthService(),
    host: createDefaultHost(),
  });
}

let current: SyncService | null = null;

export function getSyncService(): SyncService {
  if (!current) current = createDefaultSyncService();
  return current;
}

export function setSyncService(s: SyncService | null): void {
  current = s;
}

export function useSyncStatus(): SyncStatus {
  const svc = getSyncService();
  return useSyncExternalStore(svc.onStatus, svc.getStatus, svc.getStatus);
}

/** After the account is deleted: forget queue, markers and cursors (local data stays). */
export async function resetSyncLocalState(): Promise<void> {
  const svc = getSyncService() as Partial<SupabaseSyncService>;
  if (svc.resetLocalState) {
    await svc.resetLocalState();
    return;
  }
  if (getSupabaseClient()) await resetSyncState(await getDatabase());
}
