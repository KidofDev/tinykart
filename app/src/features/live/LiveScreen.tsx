import { useEffect, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import type { TimingEvent } from '@chrono/timing-core';

import { Button, LiveDisplay, Metric, Text, useTheme } from '@/features/_shim';
import { dateTime, lap, speed } from '@/features/common/format';
import { useServices, useSettings } from '@/features/common/hooks';
import { getLiveController, takePendingReplay, useLiveStore } from '@/stores/live';
import { useSettingsStore } from '@/stores/settings';

import { createFeedback } from './announcer';
import { useRunningClock } from './useRunningClock';

export const STOP_HOLD_MS = 1200;

export function LiveScreen() {
  useKeepAwake('live-session');
  const { t, i18n } = useTranslation(['live', 'common']);
  const theme = useTheme();
  const s = useServices();
  const [settings] = useSettings();
  const params = useLocalSearchParams<{ trackId?: string }>();
  const snapshot = useLiveStore((x) => x.snapshot);
  const { lapMs, publish } = useRunningClock();
  const [flashColor, setFlashColor] = useState<string>(theme.colors.accent);
  const [stopHint, setStopHint] = useState(false);
  const [stopping, setStopping] = useState(false);
  const flash = useSharedValue(0);
  const started = useRef(false);

  // landscape while driving
  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    return () => {
      void ScreenOrientation.unlockAsync().catch(() => {});
    };
  }, []);

  // hardware back must not end a session by accident
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setStopHint(true);
      return true;
    });
    return () => sub.remove();
  }, []);

  // start the session once
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const c = getLiveController();
    const st = useSettingsStore.getState().settings;
    void (async () => {
      const track = params.trackId ? await s.repos.tracks.get(params.trackId) : null;
      const replay = takePendingReplay();
      await c.start({
        track,
        replay: replay ?? undefined,
        preferred: st.preferredSource,
        engine: { minLapMs: st.minLapMs, maxHAccM: st.maxHAccM },
        setup: { kartId: st.activeKartId },
        learntTrackName: t('live:learn.trackName', {
          date: dateTime(Date.now(), i18n.language),
        }),
      });
    })().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // clock anchor + timing events (voice, haptics, flash)
  useEffect(() => {
    const c = getLiveController();
    const feedback = createFeedback(() => {
      const st = useSettingsStore.getState().settings;
      return { voice: st.voice, haptics: st.haptics, language: i18n.language, t };
    });
    const u1 = c.subscribe(() => publish(c.getAnchor()));
    const u2 = c.onEvent((e: TimingEvent) => {
      feedback(e);
      if (e.type === 'lap') {
        setFlashColor(e.isBest ? theme.colors.personalBest : theme.colors.accent);
        flash.set(
          withSequence(withTiming(0.85, { duration: 80 }), withTiming(0, { duration: 700 })),
        );
      }
    });
    return () => {
      u1();
      u2();
    };
  }, [publish, flash, theme, t, i18n.language]);

  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.get() }));

  const stop = async () => {
    if (stopping) return;
    setStopping(true);
    const res = await getLiveController().stop();
    if (res) router.replace(`/summary/${res.sessionId}`);
    else router.back();
  };

  const st = snapshot?.state ?? null;
  const phase = snapshot?.phase ?? 'locating';
  const status = snapshot?.status;
  const banner =
    phase === 'locating'
      ? t('live:banner.locating')
      : phase === 'learning'
        ? t('live:banner.learning')
        : snapshot?.learnt && snapshot.track?.splits.length === 0
          ? t('live:banner.learningLap')
          : st && !st.running
            ? t('live:banner.crossLine')
            : null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }} testID="live-screen">
      <LiveDisplay
        lapTimeMs={st?.lapElapsedMs ?? 0}
        lapTimeSv={lapMs}
        deltaMs={st?.deltaMs ?? null}
        lastLapMs={st?.lastLap?.timeMs ?? null}
        bestLapMs={st?.bestLap?.timeMs ?? null}
        predictedMs={st?.predictedMs ?? null}
        lapN={st?.lapN ?? 0}
        sector={st?.currentSector ?? 0}
        signal={status?.quality ?? 'none'}
        rateHz={status?.rateHz}
        labels={{
          lap: t('live:labels.lap'),
          last: t('live:labels.last'),
          best: t('live:labels.best'),
          predicted: t('live:labels.predicted'),
          sector: t('live:labels.sector'),
        }}
      />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 12,
          paddingBottom: 8,
          gap: 12,
        }}
      >
        <Metric
          label={t('live:labels.theoretical')}
          value={lap(st?.theoreticalBestMs ?? null)}
          size="s"
          testID="live-theoretical"
        />
        <Metric
          label={t(settings.units === 'kmh' ? 'live:labels.speedKmh' : 'live:labels.speedMph')}
          value={speed(st?.speed ?? null, settings.units)}
          size="s"
          testID="live-speed"
        />
        <View style={{ flex: 1 }}>
          {banner ? (
            <Text variant="label" testID="live-banner" accessibilityLiveRegion="polite">
              {banner}
            </Text>
          ) : null}
          {stopHint ? (
            <Text variant="caption" dim testID="live-stop-hint">
              {t('live:stop.hint')}
            </Text>
          ) : null}
        </View>
        <Button
          title={t('live:stop.hold')}
          variant="danger"
          icon="stop"
          loading={stopping}
          onPress={() => setStopHint(true)}
          onLongPress={() => void stop()}
          delayLongPress={STOP_HOLD_MS}
          accessibilityHint={t('live:stop.a11y')}
          testID="live-stop"
        />
      </View>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: flashColor,
          },
          flashStyle,
        ]}
        testID="live-flash"
      />
    </View>
  );
}
