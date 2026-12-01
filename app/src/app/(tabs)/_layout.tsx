import { Redirect, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { cockpitTab, cockpitTabScreenOptions, useTheme } from '@/design';
import { WHATS_NEW_VERSION } from '@/features/onboarding/machine';
import { useSettingsStore } from '@/stores/settings';

export default function TabsLayout() {
  const t = useTheme();
  const { t: tr } = useTranslation('common');
  const onboardingDone = useSettingsStore((s) => s.settings.onboardingDone);
  const whatsNewSeen = useSettingsStore((s) => s.settings.whatsNewSeen);
  // first launch, or existing user who has not seen "what's new" yet (shown once)
  if (!onboardingDone || whatsNewSeen !== WHATS_NEW_VERSION) return <Redirect href="/onboarding" />;
  return (
    <Tabs screenOptions={cockpitTabScreenOptions(t)}>
      <Tabs.Screen
        name="index"
        options={cockpitTab('chrono', tr('settings:tabs.track'), 'tab-track')}
      />
      <Tabs.Screen
        name="sessions"
        options={cockpitTab('flag', tr('settings:tabs.sessions'), 'tab-sessions')}
      />
      <Tabs.Screen
        name="tracks"
        options={cockpitTab('track', tr('settings:tabs.tracks'), 'tab-tracks')}
      />
      <Tabs.Screen
        name="settings"
        options={cockpitTab('settings', tr('settings:tabs.settings'), 'tab-settings')}
      />
    </Tabs>
  );
}
