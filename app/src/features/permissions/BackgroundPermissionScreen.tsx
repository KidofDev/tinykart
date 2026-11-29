/** "Keep timing with the screen off": explains background location, then asks for it. */
import { useState } from 'react';
import { Alert, Linking } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Screen } from '@/design';
import { useSettings } from '@/features/common/hooks';

import { PermissionExplainer } from './PermissionExplainer';
import { requestBackgroundLocation } from './permissions';

export function BackgroundPermissionScreen() {
  const { t } = useTranslation('onboarding');
  const [, update] = useSettings();
  const [busy, setBusy] = useState(false);

  const allow = async () => {
    setBusy(true);
    const res = await requestBackgroundLocation();
    setBusy(false);
    if (res === 'granted') {
      await update({ backgroundTracking: true });
      router.back();
      return;
    }
    Alert.alert(t('background.deniedTitle'), t('background.denied'), [
      { text: t('background.later'), style: 'cancel', onPress: () => router.back() },
      { text: t('background.openSettings'), onPress: () => void Linking.openSettings() },
    ]);
  };

  return (
    <Screen scroll testID="background-permission-screen">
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
        onPrimary={() => void allow()}
        secondary={t('background.later')}
        onSecondary={() => router.back()}
        busy={busy}
        testID="background-permission"
      />
    </Screen>
  );
}
