import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { Track } from '@chrono/timing-core';

import {
  ActivityCard,
  BatteryIndicator,
  Button,
  Card,
  Chip,
  ListItem,
  Screen,
  SectionHeader,
  SignalIndicator,
  Text,
  useTheme,
} from '@/design';
import { lap } from '@/features/common/format';
import { useFocusData, useServices, useSettings } from '@/features/common/hooks';
import { requestForegroundLocation } from '@/features/permissions/permissions';
import { useKartBox } from '@/services/ble/hooks';
import { useGpsStatus } from '@/services/gps/hooks';

export function HomeScreen() {
  const { t } = useTranslation(['live', 'common']);
  const s = useServices();
  const theme = useTheme();
  const [settings] = useSettings();
  const [trackId, setTrackId] = useState<string | null>(null);
  const box = useKartBox();
  const gps = useGpsStatus();
  const boxConnected = box.connected;
  const battery = box.status ? { pct: box.status.batteryPct, charging: box.status.charging } : null;
  const status = gps.status;

  const { data } = useFocusData(async () => {
    const [tracks, last] = await Promise.all([
      s.repos.tracks.list(),
      s.repos.sessions.list({ limit: 1 }),
    ]);
    return { tracks, last: last[0] ?? null };
  });

  const tracks: Track[] = data?.tracks ?? [];
  const last = data?.last ?? null;
  const lastTrack = last?.trackId ? tracks.find((x) => x.id === last.trackId) : undefined;
  const usePhone = settings.preferredSource === 'phone' || !boxConnected;

  const go = () => router.push({ pathname: '/live', params: trackId ? { trackId } : {} });

  /** Phone GPS needed (no box): explain before the system prompt if not granted yet. */
  const start = async () => {
    if (boxConnected) return go();
    const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
    if (!perm || perm.granted || !perm.canAskAgain) return go();
    Alert.alert(
      t('onboarding:location.title'),
      `${t('onboarding:location.why')}

${t('onboarding:location.local')}`,
      [
        { text: t('onboarding:later'), style: 'cancel', onPress: go },
        {
          text: t('onboarding:location.allow'),
          onPress: () => void requestForegroundLocation().then(go),
        },
      ],
    );
  };

  return (
    <Screen scroll testID="home-screen">
      <Text variant="display" accessibilityRole="header">
        {t('common:appName')}
      </Text>

      <Card testID="home-source-card">
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <View style={{ flex: 1, gap: theme.space(1) }}>
            <Text variant="label">
              {usePhone ? t('live:home.sourcePhone') : t('live:home.sourceKartbox')}
            </Text>
            <Text variant="caption" color="textDim">
              {boxConnected ? t('live:home.boxConnected') : t('live:home.boxNotConnected')}
            </Text>
          </View>
          {boxConnected && battery ? (
            <BatteryIndicator pct={battery.pct} charging={battery.charging} testID="home-battery" />
          ) : null}
          <SignalIndicator quality={status.quality} hz={status.rateHz} testID="home-signal" />
        </View>
        {box.lowBattery && box.status ? (
          <Text color="warning" testID="home-low-battery">
            {t('kartbox:battery.low', { pct: box.status.batteryPct })}
          </Text>
        ) : null}
        {gps.fallback ? (
          <Text variant="caption" color="warning">
            {t('kartbox:gps.fallback')}
          </Text>
        ) : null}
        {!boxConnected ? (
          <Button
            label={t('live:home.pairBox')}
            variant="ghost"
            size="sm"
            icon="bluetooth"
            onPress={() => router.push('/kartbox')}
            testID="home-pair-box"
          />
        ) : null}
      </Card>

      <SectionHeader title={t('live:home.trackTitle')} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: theme.space(2) }}
      >
        <Chip
          label={t('live:home.autoDetect')}
          selected={trackId == null}
          onPress={() => setTrackId(null)}
          testID="home-track-auto"
        />
        {tracks.map((tr) => (
          <Chip
            key={tr.id}
            label={tr.name}
            selected={trackId === tr.id}
            onPress={() => setTrackId(tr.id)}
            testID={`home-track-${tr.id}`}
          />
        ))}
      </ScrollView>
      <Text variant="caption" color="textDim">
        {trackId == null ? t('live:home.autoHint') : t('live:home.fixedHint')}
      </Text>

      <Button
        label={t('live:home.start')}
        icon="play"
        size="lg"
        block
        onPress={() => void start()}
        haptic="success"
        testID="home-start"
      />

      {last ? (
        <>
          <SectionHeader title={t('live:home.lastSession')} />
          <ActivityCard
            title={last.name ?? lastTrack?.name ?? t('live:home.untitled')}
            date={last.startedAt}
            subtitle={lastTrack?.name}
            trace={lastTrack?.outline ?? undefined}
            metrics={[
              { label: t('live:labels.best'), value: lap(last.bestLapMs) },
              { label: t('live:labels.laps'), value: String(last.lapCount) },
              {
                label: t('live:labels.theoretical'),
                value: lap(last.theoreticalBestMs),
              },
            ]}
            onPress={() => router.push(`/session/${last.id}`)}
            testID="home-last-session"
          />
        </>
      ) : null}

      <ListItem
        title={t('live:home.simulator')}
        subtitle={t('live:home.simulatorHint')}
        icon="play"
        chevron
        onPress={() => router.push('/simulator')}
        testID="home-simulator"
      />
    </Screen>
  );
}
