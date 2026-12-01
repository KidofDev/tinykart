import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';

import '@/i18n';
// registers the background location task in the global scope at bundle start
import '@/services/gps/backgroundTask';
import { useKartBoxAutoConnect } from '@/services/ble/hooks';
import { AppProviders } from '@/features/app/AppProviders';
import { useAccountBoot } from '@/features/auth/useAccountBoot';
import { useTheme } from '@/design';

function RootStack() {
  useKartBoxAutoConnect();
  useAccountBoot();
  const t = useTheme();
  const { t: tr } = useTranslation([
    'settings',
    'sessions',
    'tracks',
    'live',
    'onboarding',
    'cloud',
  ]);
  return (
    <>
      <StatusBar style={t.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.colors.bg },
          headerTintColor: t.colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: t.colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen
          name="live"
          options={{ headerShown: false, gestureEnabled: false, orientation: 'landscape' }}
        />
        <Stack.Screen
          name="summary/[id]"
          options={{ title: tr('sessions:summary.title'), gestureEnabled: false }}
        />
        <Stack.Screen name="session/[id]/index" options={{ title: tr('sessions:detail.title') }} />
        <Stack.Screen
          name="session/[id]/compare"
          options={{ title: tr('sessions:compare.title') }}
        />
        <Stack.Screen name="track/[id]" options={{ title: tr('tracks:detail.title') }} />
        <Stack.Screen name="track/edit" options={{ title: tr('tracks:editor.title') }} />
        <Stack.Screen name="kartbox" options={{ title: tr('settings:kartbox.title') }} />
        <Stack.Screen name="karts" options={{ title: tr('settings:karts.title') }} />
        <Stack.Screen name="friends" options={{ title: tr('cloud:friends.title') }} />
        <Stack.Screen name="stand/index" options={{ title: tr('cloud:stand.title') }} />
        <Stack.Screen name="stand/watch" options={{ title: tr('cloud:stand.watchTitle') }} />
        <Stack.Screen name="stand/join" options={{ headerShown: false }} />
        <Stack.Screen
          name="leaderboard/[trackId]"
          options={{ title: tr('cloud:leaderboard.title') }}
        />
        <Stack.Screen name="about" options={{ title: tr('settings:about.title') }} />
        <Stack.Screen name="simulator" options={{ title: tr('live:simulator.title') }} />
        <Stack.Screen
          name="permissions/background"
          options={{ title: tr('onboarding:background.title'), presentation: 'modal' }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <AppProviders>
      <RootStack />
    </AppProviders>
  );
}
