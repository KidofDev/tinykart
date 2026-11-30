/**
 * SEAM (lead) — SyncService access. The `auth` agent provides the Supabase implementation;
 * the disabled one keeps the app fully offline (no account, or backend not configured).
 */
import { useSyncExternalStore } from 'react';

import type { SyncService, SyncStatus } from '@/services/contracts';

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

let current: SyncService | null = null;

export function getSyncService(): SyncService {
  if (!current) current = createDisabledSyncService();
  return current;
}

export function setSyncService(s: SyncService | null): void {
  current = s;
}

export function useSyncStatus(): SyncStatus {
  const svc = getSyncService();
  return useSyncExternalStore(svc.onStatus, svc.getStatus, svc.getStatus);
}
