import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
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
} from '@/features/_shim';
import { lap, shortDate } from '@/features/common/format';
import { useFocusData, useServices, useSettings } from '@/features/common/hooks';
import type { GpsSourceStatus } from '@/services/contracts';

export function HomeScreen() {
  const { t, i18n } = useTranslation(['live', 'common']);
  const s = useServices();
  const [settings] = useSettings();
  const [trackId, setTrackId] = useState<string | null>(null);
  const [boxConnected, setBoxConnected] = useState(() => s.kartbox.isConnected());
  const [battery, setBattery] = useState<{ pct: number; charging: boolean } | null>(null);
  const [status, setStatus] = useState<GpsSourceStatus>(() => s.hub.getStatus());

  const { data } = useFocusData(async () => {
    const [tracks, last] = await Promise.all([
      s.repos.tracks.list(),
      s.repos.sessions.list({ limit: 1 }),
    ]);
    return { tracks, last: last[0] ?? null };
  }, []);

  useEffect(() => {
    const u1 = s.kartbox.onConnection(setBoxConnected);
    const u2 = s.kartbox.onStatus((f) => setBattery({ pct: f.batteryPct, charging: f.charging }));
    const u3 = s.hub.onStatus(setStatus);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [s]);

  const tracks: Track[] = data?.tracks ?? [];
  const last = data?.last ?? null;
  const lastTrack = last?.trackId ? tracks.find((x) => x.id === last.trackId) : undefined;
  const usePhone = settings.preferredSource === 'phone' || !boxConnected;

  const start = () => router.push({ pathname: '/live', params: trackId ? { trackId } : {} });

  return (
    <Screen scroll testID="home-screen">
      <Text variant="display" accessibilityRole="header">
        {t('common:appName')}
      </Text>

      <Card testID="home-source-card">
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="label">
              {usePhone ? t('live:home.sourcePhone') : t('live:home.sourceKartbox')}
            </Text>
            <Text variant="caption" dim>
              {boxConnected ? t('live:home.boxConnected') : t('live:home.boxNotConnected')}
            </Text>
          </View>
          {boxConnected && battery ? (
            <BatteryIndicator pct={battery.pct} charging={battery.charging} testID="home-battery" />
          ) : null}
          <SignalIndicator
            quality={status.quality}
            rateHz={status.rateHz}
            label={t('live:signal.label')}
            testID="home-signal"
          />
        </View>
        {!boxConnected ? (
          <Button
            title={t('live:home.pairBox')}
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
        contentContainerStyle={{ gap: 8 }}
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
      <Text variant="caption" dim>
        {trackId == null ? t('live:home.autoHint') : t('live:home.fixedHint')}
      </Text>

      <Button
        title={t('live:home.start')}
        icon="play"
        size="lg"
        onPress={start}
        haptic
        testID="home-start"
      />

      {last ? (
        <>
          <SectionHeader title={t('live:home.lastSession')} />
          <ActivityCard
            title={last.name ?? lastTrack?.name ?? t('live:home.untitled')}
            subtitle={shortDate(last.startedAt, i18n.language)}
            outline={lastTrack?.outline ?? null}
            metrics={[
              {
                label: t('live:labels.best'),
                value: lap(last.bestLapMs),
                testID: 'home-last-best',
              },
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
        onPress={() => router.push('/simulator')}
        testID="home-simulator"
      />
    </Screen>
  );
}
