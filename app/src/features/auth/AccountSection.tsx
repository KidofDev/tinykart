/**
 * SEAM (lead) — the "Account" block of the Settings screen. Owned by the `auth` agent; the `ux`
 * agent only places `<AccountSection />` in SettingsScreen. Renders nothing when the backend is
 * not configured (builds without .env).
 *
 * Signed out: one button "Create an account / Sign in". Signed in: e-mail and providers, sync
 * status, sync now, import local sessions (when some are not uploaded), export my data, sign out,
 * delete my account.
 */
import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useTranslation } from 'react-i18next';

import { Button, Card, Divider, ListItem, SectionHeader, Text, useToast } from '@/design';
import { getAuthService, useAuthState } from '@/services/auth';
import type { AuthUser } from '@/services/contracts';
import { getSyncService, useSyncStatus } from '@/services/sync';

import { DeleteAccountSheet } from './DeleteAccountSheet';
import { PublicProfile } from './PublicProfile';
import { SyncFailures, WifiOnlyToggle } from './SyncFailures';
import { syncLines } from './syncLabels';

export function AccountSection() {
  if (!getAuthService().configured) return null;
  return <AccountSectionInner />;
}

function AccountSectionInner() {
  const { t } = useTranslation(['auth', 'sync']);
  const state = useAuthState();

  if (state.status === 'signedIn') return <SignedIn user={state.user} />;
  return (
    <>
      <SectionHeader title={t('auth:account.title')} />
      <Card testID="account-section">
        {state.status === 'pendingVerification' ? (
          <ListItem
            title={t('auth:account.pending')}
            subtitle={t('auth:account.pendingMessage', { email: state.email })}
            icon="info"
            chevron
            onPress={() => router.push('/account')}
            testID="account-pending"
          />
        ) : (
          <>
            <Text variant="headline">{t('auth:account.signedOutTitle')}</Text>
            <Text color="textDim">{t('auth:account.signedOutMessage')}</Text>
            <Button
              label={t('auth:account.cta')}
              block
              loading={state.status === 'loading'}
              onPress={() => router.push('/account')}
              testID="account-sign-in"
            />
          </>
        )}
      </Card>
    </>
  );
}

function SignedIn({ user }: { user: AuthUser }) {
  const { t } = useTranslation(['auth', 'sync']);
  const toast = useToast();
  const status = useSyncStatus();
  const [localOnly, setLocalOnly] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const loadCount = useCallback(() => {
    void getSyncService()
      .localOnlyCount()
      .then((c) => setLocalOnly(c.sessions))
      .catch(() => {});
  }, []);
  useFocusEffect(loadCount);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (status.state === 'idle') loadCount();
  }, [status.state, status.lastSyncedAt, loadCount]);

  const providers = user.providers.map((p) => t(`auth:account.provider.${p}`)).join(', ');
  // relative time: at least as recent as the last sync event
  const lines = syncLines(status, Math.max(now, status.lastSyncedAt ?? 0), t);

  async function exportData() {
    setExporting(true);
    try {
      const uri = await getSyncService().exportMyData();
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/json',
          UTI: 'public.json',
          dialogTitle: t('auth:account.export'),
        });
      }
    } catch {
      toast.show({ message: t('auth:account.exportFailed'), tone: 'danger' });
    } finally {
      setExporting(false);
    }
  }

  async function signOut() {
    await getAuthService().signOut();
    toast.show({ message: t('auth:account.signedOut') });
  }

  return (
    <>
      <SectionHeader title={t('auth:account.title')} />
      <Card testID="account-section">
        <ListItem
          title={user.email ?? t('auth:account.signedInAs')}
          subtitle={t('auth:account.via', { providers })}
          icon="check"
          iconColor="accent"
          testID="account-email"
        />
        <Divider />
        <ListItem
          title={lines.title}
          subtitle={lines.detail}
          icon={status.state === 'error' || status.state === 'offline' ? 'warning' : 'chrono'}
          iconColor={status.state === 'error' ? 'danger' : 'textDim'}
          testID="account-sync-status"
        />
        <PublicProfile />
        <SyncFailures failures={status.failures ?? []} />
        <WifiOnlyToggle />
        <Button
          label={t('auth:account.syncNow')}
          variant="secondary"
          block
          loading={status.state === 'syncing'}
          onPress={() => void getSyncService().syncNow()}
          testID="account-sync-now"
        />
        {localOnly > 0 ? (
          <ListItem
            title={t('auth:account.import')}
            subtitle={t('auth:account.importCount', { count: localOnly })}
            icon="export"
            chevron
            onPress={() => router.push('/account/import')}
            testID="account-import"
          />
        ) : null}
        <ListItem
          title={t('auth:account.export')}
          subtitle={t('auth:account.exportHint')}
          icon="share"
          chevron
          disabled={exporting}
          onPress={() => void exportData()}
          testID="account-export"
        />
        {user.providers.includes('email') ? (
          <ListItem
            title={t('auth:account.changePassword')}
            icon="edit"
            chevron
            onPress={() => router.push('/account/reset')}
            testID="account-change-password"
          />
        ) : null}
        <ListItem
          title={t('auth:account.signOut')}
          icon="close"
          onPress={() => void signOut()}
          testID="account-sign-out"
        />
        <ListItem
          title={t('auth:account.delete')}
          icon="trash"
          destructive
          onPress={() => setDeleting(true)}
          testID="account-delete"
        />
      </Card>
      <DeleteAccountSheet
        visible={deleting}
        onClose={() => setDeleting(false)}
        onDeleted={() => {
          setDeleting(false);
          toast.show({ message: t('auth:delete.done'), tone: 'success', durationMs: 8000 });
        }}
      />
    </>
  );
}
