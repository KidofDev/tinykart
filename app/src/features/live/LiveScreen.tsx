import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import type { TimingEvent } from '@chrono/timing-core';

import {
  Button,
  haptic,
  Icon,
  LiveDisplay,
  Metric,
  mix,
  Text,
  ThemeProvider,
  liveColors,
  useTheme,
} from '@/design';
import { dateTime, lap, speed } from '@/features/common/format';
import { useServices, useSettings } from '@/features/common/hooks';
import { getLiveController, takePendingReplay, useLiveStore } from '@/stores/live';
import { useSettingsStore } from '@/stores/settings';
import { Tip, TIP_IDS } from '@/features/common/Tip';
import { LiveTour } from '@/features/onboarding/LiveTour';
import { StandCommandBanner } from '@/features/stand/StandCommandBanner';

import { createFeedback, lapTone } from './announcer';
import { FLASH_PEAK, LapFlash, useLapFlash } from './LapFlash';
import { statusErrorKey } from './status';
import { StopHint } from './StopHint';
import { useRunningClock } from './useRunningClock';

export const STOP_HOLD_MS = 1200;
/** How long the "no background tracking" warning stays over the driving banners. */
const BACKGROUND_WARNING_MS = 6000;
const BACKGROUND_WARNING_KEY = 'kartbox:gps.backgroundUnavailable';
export { FLASH_FADE_MS } from './LapFlash';

/** Live is always dark (read in sunlight, delta tints designed for dark). */
export function LiveScreen() {
  return (
    <ThemeProvider forceScheme="dark">
      <LiveSession />
    </ThemeProvider>
  );
}

function LiveSession() {
  useKeepAwake('live-session');
  const { t, i18n } = useTranslation(['live', 'common', 'tips']);
  const theme = useTheme();
  const s = useServices();
  const [settings] = useSettings();
  const params = useLocalSearchParams<{ trackId?: string; flashHoldMs?: string }>();
  const flashHoldMs = Math.min(10_000, Math.max(0, Number(params.flashHoldMs) || 0));
  const snapshot = useLiveStore((x) => x.snapshot);
  const { lapMs, publish } = useRunningClock();
  const [stopHint, setStopHint] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<'start' | 'stop' | null>(null);
  const flash = useLapFlash(flashHoldMs);
  const triggerFlash = flash.trigger;
  const hideStopHint = useCallback(() => setStopHint(false), []);
  const holdProgress = useSharedValue(0);
  const started = useRef(false);
  const [showBgWarning, setShowBgWarning] = useState(true);
  const bgWarned = snapshot?.status?.error === 'backgroundUnavailable';

  useEffect(() => {
    if (!bgWarned) return;
    const id = setTimeout(() => setShowBgWarning(false), BACKGROUND_WARNING_MS);
    return () => clearTimeout(id);
  }, [bgWarned]);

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
        background: st.backgroundTracking,
        deltaAgainst: st.deltaAgainst,
        learntTrackName: t('live:learn.trackName', {
          date: dateTime(Date.now(), i18n.language),
        }),
      });
    })().catch(() => setError('start'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // clock anchor + timing events (voice, haptics, flash). The flash only writes shared values:
  // no React render on a lap, the UI-thread clock is never held up.
  useEffect(() => {
    const c = getLiveController();
    const feedback = createFeedback(() => {
      const st = useSettingsStore.getState().settings;
      return { voice: st.voice, haptics: st.haptics, language: i18n.language, t };
    });
    const u1 = c.subscribe(() => publish(c.getAnchor()));
    const u2 = c.onEvent((e: TimingEvent) => {
      feedback(e);
      if (e.type === 'lap') triggerFlash(lapTone(e));
    });
    return () => {
      u1();
      u2();
    };
  }, [publish, triggerFlash, t, i18n.language]);

  const holdStyle = useAnimatedStyle(() => ({ width: `${holdProgress.get() * 100}%` }));

  const stop = async () => {
    if (stopping) return;
    setStopping(true);
    setError(null);
    try {
      const res = await getLiveController().stop();
      if (res) router.replace(`/summary/${res.sessionId}`);
      else router.back();
    } catch {
      setError('stop');
    } finally {
      setStopping(false);
      holdProgress.set(0);
    }
  };

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  /**
   * After a failed start: just go back. The controller is not ours to cancel
   * (the start may have failed because another session was already running).
   */
  const back = () => leave();

  /** After a failed save: drop the session, once the driver confirms. */
  const quit = () => {
    Alert.alert(t('live:error.quitConfirmTitle'), t('live:error.quitConfirmBody'), [
      { text: t('common:actions.cancel'), style: 'cancel' },
      {
        text: t('live:error.quit'),
        style: 'destructive',
        onPress: () => {
          void getLiveController()
            .cancel()
            .catch(() => {})
            .then(leave);
        },
      },
    ]);
  };

  const st = snapshot?.state ?? null;
  const phase = snapshot?.phase ?? 'locating';
  const status = snapshot?.status;
  const rawStatusError = statusErrorKey(status);
  // the background warning is told briefly, then the driving banners take over
  const statusError =
    rawStatusError === BACKGROUND_WARNING_KEY && !showBgWarning ? null : rawStatusError;
  const warning =
    statusError != null ||
    (st?.running === true && (status?.quality === 'poor' || status?.quality === 'none'));
  const banner =
    statusError != null
      ? t(statusError)
      : phase === 'locating'
        ? t('live:banner.locating')
        : phase === 'learning'
          ? t('live:banner.learning')
          : snapshot?.learnt && snapshot.track?.splits.length === 0
            ? t('live:banner.learningLap')
            : st && !st.running
              ? t('live:banner.crossLine')
              : status && (status.quality === 'poor' || status.quality === 'none')
                ? t('live:banner.poorSignal')
                : null;

  return (
    <View style={{ flex: 1, backgroundColor: liveColors.neutral }} testID="live-screen">
      <LiveDisplay
        style={{ flex: 1 }}
        lapTimeMs={st?.lapElapsedMs ?? 0}
        lapTimeValue={lapMs}
        deltaMs={st?.deltaMs ?? null}
        lastLapMs={st?.lastLap?.timeMs ?? null}
        bestLapMs={st?.bestLap?.timeMs ?? null}
        lastLapIsBest={st?.lastLap != null && st.lastLap.n === st.bestLap?.n}
        predictedMs={st?.predictedMs ?? null}
        lapN={st?.lapN ?? 0}
        sector={st?.currentSector ?? 0}
        sectorCount={(snapshot?.track?.splits.length ?? 0) + 1}
        signal={status?.quality ?? 'none'}
        signalHz={status?.rateHz ?? null}
        orientation="landscape"
        underlay={<LapFlash flash={flash.flash} tone={flash.tone} />}
        flash={flash.flash}
        flashPeak={FLASH_PEAK}
        testID="live-display"
      />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: theme.space(3),
          paddingBottom: theme.space(2),
          gap: theme.space(3),
        }}
      >
        {st?.deltaReference ? (
          <Text variant="caption" color="textDim" testID="live-delta-reference">
            {st.deltaReference === 'reference'
              ? t('live:deltaRef.record')
              : t('live:deltaRef.session')}
          </Text>
        ) : null}
        <Metric
          label={t('live:labels.theoretical')}
          value={lap(st?.theoreticalBestMs ?? null)}
          size="S"
          testID="live-theoretical"
        />
        <Metric
          label={t(settings.units === 'kmh' ? 'live:labels.speedKmh' : 'live:labels.speedMph')}
          value={speed(st?.speed ?? null, settings.units)}
          size="S"
          testID="live-speed"
        />
        <View style={{ flex: 1 }}>
          {banner ? (
            <Text
              variant={warning ? 'bodyStrong' : 'headline'}
              testID="live-banner"
              accessibilityLiveRegion="polite"
              style={
                warning
                  ? {
                      backgroundColor: theme.colors.warning,
                      color: theme.colors.bg,
                      paddingHorizontal: theme.space(2),
                      borderRadius: theme.radius.sm,
                      alignSelf: 'flex-start',
                    }
                  : undefined
              }
            >
              {banner}
            </Text>
          ) : null}
          <StopHint visible={stopHint} onHide={hideStopHint} />
        </View>
        <View>
          {/* first-session tip, floating above the button: it never pushes or covers the clock */}
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              right: 0,
              bottom: '100%',
              marginBottom: theme.space(2),
              width: 280,
            }}
          >
            <Tip id={TIP_IDS.liveStop} text={t('tips:liveStop')} placement="above" />
          </View>
          <Pressable
            onPress={() => setStopHint(true)}
            onPressIn={() => {
              haptic('tap');
              holdProgress.set(withTiming(1, { duration: STOP_HOLD_MS }));
            }}
            onPressOut={() => {
              if (!stopping) holdProgress.set(withTiming(0, { duration: 150 }));
            }}
            onLongPress={() => void stop()}
            delayLongPress={STOP_HOLD_MS}
            disabled={stopping}
            accessibilityRole="button"
            accessibilityLabel={t('live:stop.hold')}
            accessibilityHint={t('live:stop.a11y')}
            accessibilityState={{ busy: stopping }}
            testID="live-stop"
            style={({ pressed }) => ({
              minHeight: theme.hitSlop,
              minWidth: theme.hitSlop,
              paddingHorizontal: theme.space(4),
              borderRadius: theme.radius.pill,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: theme.space(2),
              overflow: 'hidden',
              backgroundColor: pressed
                ? mix(theme.colors.danger, theme.colors.bg, 0.3)
                : theme.colors.danger,
            })}
          >
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  bottom: 0,
                  backgroundColor: theme.colors.danger,
                },
                holdStyle,
              ]}
            />
            <Icon name="stop" rawColor={theme.colors.bg} size={18} />
            <Text variant="bodyStrong" style={{ color: theme.colors.bg }}>
              {stopping ? t('live:stop.saving') : t('live:stop.hold')}
            </Text>
          </Pressable>
        </View>
      </View>
      {error ? (
        <View
          testID="live-error"
          style={{
            position: 'absolute',
            left: theme.space(8),
            right: theme.space(8),
            top: theme.space(8),
            padding: theme.space(4),
            gap: theme.space(3),
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.surface,
          }}
        >
          <Text variant="headline" accessibilityLiveRegion="assertive">
            {error === 'stop' ? t('live:error.stop') : t('live:error.start')}
          </Text>
          <View style={{ flexDirection: 'row', gap: theme.space(3) }}>
            {error === 'stop' ? (
              <Button
                label={t('live:error.retry')}
                onPress={() => void stop()}
                loading={stopping}
                testID="live-error-retry"
              />
            ) : null}
            <Button
              label={error === 'stop' ? t('live:error.quit') : t('live:error.back')}
              variant={error === 'stop' ? 'danger' : 'primary'}
              onPress={error === 'stop' ? quit : back}
              testID="live-error-quit"
            />
          </View>
        </View>
      ) : null}
      <StandCommandBanner />
      <LiveTour />
    </View>
  );
}
