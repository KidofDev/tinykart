/**
 * Step 4 — permissions, one explanation screen BEFORE each system prompt:
 * location (always), Bluetooth (KartBox chosen), notifications (Android 13+), then the optional
 * "keep timing with the screen off" (background location). A refusal is explained once, on the
 * next screen, with a button to the phone settings; the app stays usable.
 */
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Text, Toggle, useTheme } from '@/design';
import { useServices, useSettings } from '@/features/common/hooks';
import { PermissionExplainer } from '@/features/permissions/PermissionExplainer';
import {
  requestBackgroundLocation,
  requestForegroundLocation,
  type PermissionOutcome,
} from '@/features/permissions/permissions';

import {
  needsNotificationPermission,
  permissionQueue,
  requestNotifications,
  type PermissionSub,
} from '../permissionSteps';

type Denied = 'location' | 'bluetooth' | 'notifications' | 'background';

export function PermissionsStep({
  source,
  onDone,
}: {
  source: 'kartbox' | 'phone' | undefined;
  onDone: () => void;
}) {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const s = useServices();
  const [settings, update] = useSettings();
  const queue = permissionQueue({ source, notifications: needsNotificationPermission() });
  const [sub, setSub] = useState<PermissionSub>(queue[0]!);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState<Denied | null>(null);
  const [screenOff, setScreenOff] = useState(settings.backgroundTracking);

  /** Moves to the screen after `from`; the refusal note only lives on that next screen. */
  const advance = (from: PermissionSub, refused: Denied | null) => {
    setDenied(refused);
    const i = queue.indexOf(from);
    const nextSub = queue[i + 1];
    if (nextSub) setSub(nextSub);
    else onDone();
  };

  const ask = async (from: PermissionSub, req: () => Promise<PermissionOutcome | boolean>) => {
    setBusy(true);
    let ok = false;
    try {
      const r = await req();
      ok = r === true || r === 'granted';
    } catch {
      ok = false;
    } finally {
      setBusy(false);
    }
    advance(from, ok ? null : (from as Denied));
  };

  const note = denied ? (
    <Card variant="outline" testID="onboarding-denied">
      <Text color="warning" testID="onboarding-note" accessibilityLiveRegion="polite">
        {t(`${denied}.denied`)}
      </Text>
      <Button
        label={t('openSettings')}
        icon="settings"
        variant="secondary"
        size="sm"
        onPress={() => void Linking.openSettings()}
        testID="onboarding-open-settings"
      />
    </Card>
  ) : null;

  let body: React.ReactNode;
  if (sub === 'location') {
    body = (
      <PermissionExplainer
        icon="gps"
        title={t('location.title')}
        points={[
          { icon: 'chrono', text: t('location.why') },
          { icon: 'info', text: t('location.when') },
          { icon: 'check', text: t('location.local') },
        ]}
        primary={t('location.allow')}
        onPrimary={() => void ask('location', requestForegroundLocation)}
        secondary={t('later')}
        onSecondary={() => advance('location', null)}
        busy={busy}
        testID="onboarding-location"
      />
    );
  } else if (sub === 'bluetooth') {
    body = (
      <PermissionExplainer
        icon="bluetooth"
        title={t('bluetooth.title')}
        points={[
          { icon: 'box', text: t('bluetooth.why') },
          { icon: 'info', text: t('bluetooth.when') },
          { icon: 'check', text: t('bluetooth.local') },
        ]}
        primary={t('bluetooth.allow')}
        onPrimary={() => void ask('bluetooth', () => s.kartbox.ensureReady())}
        secondary={t('later')}
        onSecondary={() => advance('bluetooth', null)}
        busy={busy}
        testID="onboarding-bluetooth"
      />
    );
  } else if (sub === 'notifications') {
    body = (
      <PermissionExplainer
        icon="chrono"
        title={t('notifications.title')}
        points={[
          { icon: 'chrono', text: t('notifications.why') },
          { icon: 'info', text: t('notifications.when') },
          { icon: 'check', text: t('notifications.local') },
        ]}
        primary={t('notifications.allow')}
        onPrimary={() => void ask('notifications', requestNotifications)}
        secondary={t('later')}
        onSecondary={() => advance('notifications', null)}
        busy={busy}
        testID="onboarding-notifications"
      />
    );
  } else if (sub === 'screenOff') {
    body = (
      <View style={{ gap: theme.space(5) }}>
        <Text variant="title" accessibilityRole="header">
          {t('screenOff.title')}
        </Text>
        <Text color="textDim">{t('screenOff.body')}</Text>
        <Card>
          <Toggle
            label={t('screenOff.toggle')}
            value={screenOff}
            onValueChange={setScreenOff}
            testID="onboarding-screen-off"
          />
        </Card>
        <Text variant="caption" color="textDim">
          {t('screenOff.hint')}
        </Text>
        <Button
          label={t('next')}
          block
          size="lg"
          onPress={() => {
            if (screenOff) {
              setDenied(null);
              setSub('background');
            } else {
              void update({ backgroundTracking: false }).then(onDone);
            }
          }}
          testID="onboarding-permissions-next"
        />
      </View>
    );
  } else {
    body = (
      <PermissionExplainer
        icon="gps"
        title={t('background.heading')}
        points={[
          { icon: 'chrono', text: t('background.why') },
          { icon: 'info', text: t('background.when') },
          { icon: 'check', text: t('background.local') },
          { icon: 'settings', text: t('background.how') },
        ]}
        primary={t('background.allow')}
        onPrimary={() => {
          setBusy(true);
          void requestBackgroundLocation().then(async (r) => {
            setBusy(false);
            await update({ backgroundTracking: r === 'granted' });
            if (r === 'granted') onDone();
            else {
              setScreenOff(false);
              setDenied('background');
              setSub('screenOff');
            }
          });
        }}
        secondary={t('background.later')}
        onSecondary={() => {
          setScreenOff(false);
          void update({ backgroundTracking: false }).then(onDone);
        }}
        busy={busy}
        testID="onboarding-background"
      />
    );
  }

  return (
    <View style={{ gap: theme.space(4) }} testID={`onboarding-permissions-${sub}`}>
      {note}
      {body}
    </View>
  );
}
