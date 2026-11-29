import { Redirect, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Icon, useTheme, type IconName } from '@/design';
import { useSettingsStore } from '@/stores/settings';

function tabIcon(name: IconName) {
  return function TabIcon({ color, size }: { color: unknown; size: number }) {
    return (
      <Icon name={name} rawColor={typeof color === 'string' ? color : undefined} size={size} />
    );
  };
}

export default function TabsLayout() {
  const t = useTheme();
  const { t: tr } = useTranslation('common');
  const onboardingDone = useSettingsStore((s) => s.settings.onboardingDone);
  if (!onboardingDone) return <Redirect href="/onboarding" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.colors.accent,
        tabBarInactiveTintColor: t.colors.textDim,
        tabBarStyle: { backgroundColor: t.colors.surface, borderTopColor: t.colors.border },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: tr('settings:tabs.track'),
          tabBarIcon: tabIcon('flag'),
          tabBarButtonTestID: 'tab-track',
        }}
      />
      <Tabs.Screen
        name="sessions"
        options={{
          title: tr('settings:tabs.sessions'),
          tabBarIcon: tabIcon('chrono'),
          tabBarButtonTestID: 'tab-sessions',
        }}
      />
      <Tabs.Screen
        name="tracks"
        options={{
          title: tr('settings:tabs.tracks'),
          tabBarIcon: tabIcon('map'),
          tabBarButtonTestID: 'tab-tracks',
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: tr('settings:tabs.settings'),
          tabBarIcon: tabIcon('settings'),
          tabBarButtonTestID: 'tab-settings',
        }}
      />
    </Tabs>
  );
}
