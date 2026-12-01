/**
 * Home ("Piste"), « Cockpit » layout: greeting, GPS / KartBox source card with its gauge, the
 * chosen circuit with its trace (picker in a sheet), the circuit record, first-run simulator
 * card, last session, and the main action "Start" pinned in the thumb zone. Start = 1 tap,
 * 2 with the location explanation.
 */
import { useState } from 'react';
import { View } from 'react-native';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { Track } from '@chrono/timing-core';

import {
  ActivityCard,
  Badge,
  BatteryIndicator,
  Button,
  Card,
  Icon,
  ListItem,
  NumericText,
  Screen,
  SectionHeader,
  Sheet,
  SignalIndicator,
  Text,
  TraceThumbnail,
  useTheme,
} from '@/design';
import { lap } from '@/features/common/format';
import { useFocusData, useServices, useSettings } from '@/features/common/hooks';
import { useHidden } from '@/features/common/pendingDeletes';
import { Tip, TIP_IDS } from '@/features/common/Tip';
import { useStartSession } from '@/features/common/useStartSession';
import { useKartBox } from '@/services/ble/hooks';
import { useGpsStatus } from '@/services/gps/hooks';

type PhonePermission = 'granted' | 'ask' | 'blocked';

async function phonePermission(): Promise<PhonePermission> {
  const p = await Location.getForegroundPermissionsAsync().catch(() => null);
  if (!p || p.granted) return 'granted';
  return p.canAskAgain ? 'ask' : 'blocked';
}

export function HomeScreen() {
  const { t, i18n } = useTranslation(['live', 'tips', 'common', 'sessions']);
  const s = useServices();
  const theme = useTheme();
  const [settings] = useSettings();
  const [trackId, setTrackId] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const box = useKartBox();
  const gps = useGpsStatus();
  const { start, sheet } = useStartSession();
  const sessionHidden = useHidden('session');
  const trackHidden = useHidden('track');

  const { data } = useFocusData(async () => {
    const [tracks, last, records, perm] = await Promise.all([
      s.repos.tracks.list(),
      // 5: a few may be hidden while their deletion can still be undone
      s.repos.sessions.list({ limit: 5 }),
      s.repos.sessions.records(),
      phonePermission(),
    ]);
    return { tracks, last, records, perm };
  });

  const tracks: Track[] = (data?.tracks ?? []).filter((x) => !trackHidden(x.id));
  const last = (data?.last ?? []).find((x) => !sessionHidden(x.id)) ?? null;
  const firstRun = data != null && last == null;
  const chosen = trackId ? (tracks.find((x) => x.id === trackId) ?? null) : null;
  const lastTrack = last?.trackId ? tracks.find((x) => x.id === last.trackId) : undefined;
  const recordOf = (id: string | null | undefined) =>
    id ? (data?.records.find((r) => r.trackId === id) ?? null) : null;
  const chosenRecord = recordOf(chosen?.id);
  const lastRecord = recordOf(lastTrack?.id);
  // the record card follows the chosen circuit, else the circuit of the last session
  const shownTrack = chosen ?? lastTrack;
  const shownRecord = chosen ? chosenRecord : lastRecord;
  const name = settings.profile.firstName.trim();
  const today = new Date().toLocaleDateString(i18n.language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  // ---- one-line status: what will time me, and is it ready?
  const boxConnected = box.connected;
  const boxBusy = box.state === 'connecting' || box.state === 'reconnecting';
  let statusText: string;
  let statusTone: 'text' | 'warning' = 'text';
  if (boxConnected) {
    statusText = box.status
      ? t('live:home.status.boxBattery', { pct: box.status.batteryPct })
      : t('live:home.status.box');
  } else if (boxBusy) {
    statusText = t('live:home.status.boxConnecting');
  } else if (data?.perm === 'blocked') {
    statusText = t('live:home.status.phoneBlocked');
    statusTone = 'warning';
  } else if (data?.perm === 'ask') {
    statusText = t('live:home.status.phoneAsk');
  } else {
    statusText = t('live:home.status.phone');
  }
  const quality = gps.status.quality;
  const signalTone =
    quality === 'good'
      ? 'faster'
      : quality === 'fair'
        ? 'warning'
        : quality === 'poor'
          ? 'danger'
          : 'textDim';
  const signalGlyph = quality === 'good' ? '▲' : quality === 'none' ? '●' : '▼';

  const startButton = (
    <View style={{ gap: theme.space(2) }}>
      <Tip id={TIP_IDS.homeStart} text={t('tips:homeStart')} placement="above" />
      <Button
        label={t('live:home.start')}
        icon="play"
        size="lg"
        block
        onPress={() => start(trackId)}
        haptic="success"
        accessibilityHint={
          chosen
            ? t('live:home.trackRow', { name: chosen.name })
            : t('live:home.trackRow', { name: t('live:home.autoDetect') })
        }
        testID="home-start"
      />
    </View>
  );

  const outline = (chosen ?? lastTrack)?.outline ?? undefined;

  return (
    <Screen
      scroll
      edges={['top', 'left', 'right']}
      footer={startButton}
      contentStyle={{ gap: theme.space(3) }}
      testID="home-screen"
    >
      <View style={{ gap: theme.space(0.5), marginTop: theme.space(2) }}>
        <Text variant="display" accessibilityRole="header" testID="home-greeting">
          {name ? t('live:home.greeting', { name }) : t('live:home.greetingNoName')}
        </Text>
        <Text variant="caption" color="textDim">
          {today}
        </Text>
      </View>

      <Card style={{ gap: theme.space(2) }} testID="home-source-card">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(2) }}>
          <Text variant="label" color="textDim" style={{ flex: 1 }}>
            {t('live:home.source')}
          </Text>
          {gps.status.state !== 'idle' ? (
            <Text variant="bodyStrong" color={signalTone} testID="home-signal-text">
              {`${signalGlyph} ${t(`common:signal.${quality}`)}`}
            </Text>
          ) : !boxConnected && !boxBusy ? (
            <Button
              label={t('live:home.pairBox')}
              variant="ghost"
              size="sm"
              icon="bluetooth"
              onPress={() => router.push('/kartbox')}
              testID="home-pair-box"
            />
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(3) }}>
          {gps.status.state !== 'idle' ? (
            <SignalIndicator
              quality={quality}
              hz={gps.status.rateHz}
              size={18}
              testID="home-signal"
            />
          ) : (
            <Icon name={boxConnected ? 'box' : 'gps'} size={20} color="textDim" />
          )}
          <Text
            style={{ flex: 1 }}
            color={statusTone}
            numberOfLines={2}
            testID="home-status"
            accessibilityLiveRegion="polite"
          >
            {statusText}
          </Text>
          {boxConnected && box.status ? (
            <BatteryIndicator
              pct={box.status.batteryPct}
              charging={box.status.charging}
              testID="home-battery"
            />
          ) : null}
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
      </Card>

      <Card
        onPress={() => setPicker(true)}
        accessibilityLabel={t('live:home.trackRow', {
          name: chosen ? chosen.name : t('live:home.autoDetect'),
        })}
        accessibilityHint={t('live:home.trackPickerHint')}
        testID="home-track-picker"
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(3) }}>
          <View style={{ width: 88, height: 52, alignItems: 'center', justifyContent: 'center' }}>
            {outline && outline.length > 1 ? (
              <TraceThumbnail points={outline} width={88} height={52} strokeWidth={3} closed />
            ) : (
              <Icon name="flag" size={28} color="textFaint" />
            )}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline" numberOfLines={1}>
              {t('live:home.trackRow', { name: chosen ? chosen.name : t('live:home.autoDetect') })}
            </Text>
            <Text variant="caption" color="textDim" numberOfLines={2}>
              {chosen
                ? chosenRecord
                  ? t('live:home.record', { time: lap(chosenRecord.timeMs, 3) })
                  : t('live:home.fixedHint')
                : t('live:home.autoShort')}
            </Text>
          </View>
          <Icon name="chevronRight" size={20} color="textDim" />
        </View>
      </Card>

      {firstRun ? (
        <Card
          style={{ gap: theme.space(3), borderColor: theme.colors.accent }}
          testID="home-first-run"
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(2) }}>
            <Icon name="play" color="accent" size={22} />
            <Text variant="headline" style={{ flex: 1 }}>
              {t('live:home.firstRun.title')}
            </Text>
          </View>
          <Text color="textDim">{t('live:home.firstRun.message')}</Text>
          <Button
            label={t('live:home.firstRun.action')}
            variant="secondary"
            icon="play"
            block
            onPress={() => router.push('/simulator')}
            testID="home-simulator"
          />
        </Card>
      ) : null}

      {shownTrack && shownRecord ? (
        <Card
          onPress={() => router.push(`/session/${shownRecord.sessionId}`)}
          accessibilityLabel={t('live:home.recordA11y', {
            track: shownTrack.name,
            time: lap(shownRecord.timeMs, 3),
          })}
          testID="home-track-record"
        >
          <Text variant="label" color="textDim">
            {t('live:home.recordLabel')}
          </Text>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: theme.space(2),
            }}
          >
            <NumericText value={lap(shownRecord.timeMs, 3)} variant="numericL" />
            <Badge tone="best" label={t('common:activity.personalBest')} />
          </View>
          <Text variant="caption" color="textDim" numberOfLines={1}>
            {shownTrack.name}
          </Text>
        </Card>
      ) : null}

      {last ? (
        <>
          <SectionHeader title={t('live:home.lastSession')} />
          <ActivityCard
            title={last.name ?? lastTrack?.name ?? t('live:home.untitled')}
            date={last.startedAt}
            subtitle={lastTrack?.name}
            trace={lastTrack?.outline ?? undefined}
            personalBest={lastRecord?.sessionId === last.id}
            metrics={[
              {
                label: t('live:labels.best'),
                value: lap(last.bestLapMs),
                highlight: lastRecord?.sessionId === last.id,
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
          <ListItem
            title={t('live:home.simulator')}
            subtitle={t('live:home.simulatorHint')}
            icon="play"
            chevron
            onPress={() => router.push('/simulator')}
            testID="home-simulator"
          />
        </>
      ) : null}

      <Sheet
        visible={picker}
        onClose={() => setPicker(false)}
        title={t('live:home.trackPickerTitle')}
        testID="home-track-sheet"
      >
        <View style={{ gap: theme.space(1) }}>
          <ListItem
            title={t('live:home.autoDetect')}
            subtitle={t('live:home.autoHint')}
            icon={trackId == null ? 'check' : 'gps'}
            iconColor={trackId == null ? 'accent' : undefined}
            onPress={() => {
              setTrackId(null);
              setPicker(false);
            }}
            testID="home-track-auto"
          />
          {tracks.map((tr) => {
            const rec = recordOf(tr.id);
            return (
              <ListItem
                key={tr.id}
                title={tr.name}
                subtitle={rec ? t('live:home.record', { time: lap(rec.timeMs, 3) }) : undefined}
                icon={trackId === tr.id ? 'check' : 'flag'}
                iconColor={trackId === tr.id ? 'accent' : undefined}
                onPress={() => {
                  setTrackId(tr.id);
                  setPicker(false);
                }}
                testID={`home-track-${tr.id}`}
              />
            );
          })}
          <ListItem
            title={t('live:home.createTrack')}
            icon="plus"
            chevron
            onPress={() => {
              setPicker(false);
              router.push('/track/edit');
            }}
            testID="home-track-create"
          />
        </View>
      </Sheet>
      {sheet}
    </Screen>
  );
}
