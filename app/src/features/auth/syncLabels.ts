/** Human wording of the sync status (pure: tested). */
import type { TFunction } from 'i18next';

import type { SyncStatus } from '@/services/contracts';

export function relativeTime(at: number, now: number, t: TFunction): string {
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  if (min < 1) return t('sync:justNow');
  if (min < 60) return t('sync:minutesAgo', { count: min });
  const h = Math.floor(min / 60);
  if (h < 24) return t('sync:hoursAgo', { count: h });
  return new Date(at).toLocaleDateString();
}

export function syncLines(
  s: SyncStatus,
  now: number,
  t: TFunction,
): { title: string; detail: string } {
  const title = s.state === 'error' && s.error ? t(s.error) : t(`sync:state.${s.state}`);
  const parts: string[] = [];
  parts.push(
    s.lastSyncedAt
      ? t('sync:lastSynced', { when: relativeTime(s.lastSyncedAt, now, t) })
      : t('sync:never'),
  );
  if (s.pending > 0) parts.push(t('sync:pending', { count: s.pending }));
  return { title, detail: parts.join(' · ') };
}
