/** Items the server refused for good: listed in the account screen, never "pending" silently. */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, ListItem, Text, Toggle } from '@/design';
import type { SyncFailure } from '@/services/contracts';
import { getSyncService } from '@/services/sync';
import type { SupabaseSyncService } from '@/services/sync/engine';

const svc = () => getSyncService() as Partial<SupabaseSyncService>;

export function failureLine(f: SyncFailure, t: (k: string, o?: object) => string): string {
  const entity = t(`sync:failures.entity.${f.entity}`);
  const known =
    f.error &&
    ['invalid', 'quota_exceeded', 'too_large', 'clock_skew', 'unknown_entity', 'trace'].includes(
      f.error,
    );
  return known
    ? `${entity} · ${t(`sync:failures.code.${f.error}`)}`
    : f.error
      ? `${entity} · ${f.error}`
      : entity;
}

export function SyncFailures({ failures }: { failures: SyncFailure[] }) {
  const { t } = useTranslation('sync');
  if (failures.length === 0) return null;
  const shown = failures.slice(0, 5);
  return (
    <>
      <ListItem
        title={t('failures.title', { count: failures.length })}
        subtitle={shown.map((f) => failureLine(f, t as never)).join('\n')}
        icon="warning"
        iconColor="danger"
        testID="account-sync-failures"
      />
      <Text color="textDim">{t('failures.dismissHint')}</Text>
      <Button
        label={t('failures.retry')}
        variant="secondary"
        block
        onPress={() => void svc().retryFailed?.()}
        testID="account-sync-retry"
      />
      <Button
        label={t('failures.dismiss')}
        variant="ghost"
        block
        onPress={() => void svc().dismissFailed?.()}
        testID="account-sync-dismiss"
      />
    </>
  );
}

export function WifiOnlyToggle() {
  const { t } = useTranslation('sync');
  const [on, setOn] = useState(false);
  useEffect(() => {
    void svc().getWifiOnly?.().then(setOn);
  }, []);
  if (!svc().setWifiOnly) return null;
  return (
    <>
      <Toggle
        label={t('wifiOnly.label')}
        value={on}
        onValueChange={(v) => {
          setOn(v);
          void svc().setWifiOnly?.(v);
        }}
        testID="account-wifi-only"
      />
      <Text color="textDim">{t('wifiOnly.hint')}</Text>
    </>
  );
}
