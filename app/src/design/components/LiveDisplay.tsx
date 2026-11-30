import { useEffect } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import type { SignalQuality } from '@/services/contracts';

import { mix } from '../color';
import { formatDeltaMs, formatTime } from '../format';
import { useTheme } from '../theme';
import { liveColors, typography } from '../tokens';
import { NumericText, spokenNumber } from './NumericText';
import { SignalIndicator } from './SignalIndicator';
import { Text } from './Text';

export interface LiveDisplayProps {
  /** Elapsed time of the lap in progress (ms). Ignored when `lapTimeValue` is given. */
  lapTimeMs: number | null;
  /**
   * Running clock driven on the UI thread (ms). When provided, the lap time ticks at display
   * refresh rate without any React re-render.
   */
  lapTimeValue?: SharedValue<number>;
  /** Predictive delta vs best lap (negative = faster), null = no reference yet. */
  deltaMs: number | null;
  lastLapMs: number | null;
  bestLapMs: number | null;
  /** Lap in progress (1-based), 0 before the first crossing. */
  lapN: number;
  /** Current sector, 0-based like `LiveState.currentSector`. */
  sector: number;
  /** Number of sectors of the track (hidden when ≤ 1). Default 1. */
  sectorCount?: number;
  signal: SignalQuality;
  signalHz?: number | null;
  predictedMs: number | null;
  /** Last lap was a personal best → shown in violet. */
  lastLapIsBest?: boolean;
  /** Delta (ms) at which the background is fully green / red. Default 1000. */
  deltaRangeMs?: number;
  /** Layout; `auto` follows the window aspect ratio. */
  orientation?: 'auto' | 'landscape' | 'portrait';
  /** Size used to scale the figures (default: window). Set it when not full screen. */
  viewport?: { width: number; height: number };
  /** Digits of the running clock (default 1: tenths are readable at speed). */
  clockDigits?: 1 | 2;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Minimum tint as soon as there is a delta, so the colour reads at a glance. */
const MIN_TINT = 0.35;

/** Background intensity −1 (slower, red) … 0 … +1 (faster, green). */
export function deltaIntensity(deltaMs: number | null, rangeMs = 1000): number {
  'worklet';
  if (deltaMs == null || !Number.isFinite(deltaMs) || deltaMs === 0) return 0;
  const mag = Math.min(1, Math.abs(deltaMs) / Math.max(1, rangeMs));
  const v = MIN_TINT + (1 - MIN_TINT) * mag;
  return deltaMs < 0 ? v : -v;
}

/** Static background colour for a delta (same blend as the animated one). */
export function liveBackground(deltaMs: number | null, rangeMs = 1000): string {
  const p = deltaIntensity(deltaMs, rangeMs);
  return p >= 0
    ? mix(liveColors.neutral, liveColors.faster, p)
    : mix(liveColors.neutral, liveColors.slower, -p);
}

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/**
 * Presentation-only Live screen: huge figures readable at 1 m, background blending to green /
 * red with the delta. Always dark (instrument mode) whatever the app theme. No timing logic.
 */
export function LiveDisplay({
  lapTimeMs,
  lapTimeValue,
  deltaMs,
  lastLapMs,
  bestLapMs,
  lapN,
  sector,
  sectorCount = 1,
  signal,
  signalHz,
  predictedMs,
  lastLapIsBest = false,
  deltaRangeMs = 1000,
  orientation = 'auto',
  clockDigits = 1,
  viewport,
  style,
  testID = 'live-display',
}: LiveDisplayProps) {
  const { t } = useTranslation('common');
  const { space, fontFamilies, durations } = useTheme();
  const windowSize = useWindowDimensions();
  const { width, height } = viewport ?? windowSize;
  const reduced = useReducedMotion();
  const landscape = orientation === 'auto' ? width > height : orientation === 'landscape';

  // ---- background blend ----
  const target = deltaIntensity(deltaMs, deltaRangeMs);
  const tint = useSharedValue(target);
  useEffect(() => {
    tint.value = withTiming(target, { duration: reduced ? 0 : durations.live });
  }, [target, reduced, durations.live, tint]);
  const bgStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      tint.value,
      [-1, 0, 1],
      [liveColors.slower, liveColors.neutral, liveColors.faster],
    ),
  }));

  // ---- running clock on the UI thread ----
  const fallbackClock = useSharedValue(lapTimeMs ?? 0);
  useEffect(() => {
    fallbackClock.value = lapTimeMs ?? 0;
  }, [lapTimeMs, fallbackClock]);
  const clock = lapTimeValue ?? fallbackClock;
  const hasClock = lapTimeValue != null || lapTimeMs != null;
  const clockProps = useAnimatedProps(() => {
    const text = hasClock ? formatTime(clock.value, clockDigits, 'floor') : '—';
    return { text, defaultValue: text } as never;
  });
  const initialClock = hasClock ? formatTime(lapTimeMs ?? 0, clockDigits, 'floor') : '—';

  // ---- sizes from the viewport (figures fill the screen) ----
  const deltaSize = landscape
    ? Math.min(height * 0.46, (width * 0.58) / 3.1)
    : Math.min(width / 3.1, height * 0.2);
  const clockSize = landscape
    ? Math.min(height * 0.24, (width * 0.4) / 3.3)
    : Math.min(width / 4, height * 0.12);
  const smallSize = landscape
    ? Math.min(height * 0.12, width / 15)
    : Math.min(width / 9.5, height * 0.06);
  const labelSize = Math.max(13, Math.round(smallSize * 0.34));

  const deltaText = deltaMs == null ? '—' : formatDeltaMs(deltaMs, 2);
  const lapLabel = lapN > 0 ? t('live.lapN', { n: lapN }) : t('live.waiting');
  const showSector = sectorCount > 1 && lapN > 0;

  const label = (s: string) => (
    <Text
      variant="label"
      maxFontSizeMultiplier={1.3}
      style={{ color: liveColors.textDim, fontSize: labelSize, lineHeight: labelSize * 1.25 }}
    >
      {s}
    </Text>
  );

  const deltaBlock = (
    <View
      style={styles.center}
      accessible
      accessibilityLabel={`${t('live.delta')} ${spokenNumber(deltaText)}`}
      testID="live-delta"
    >
      {label(t('live.delta'))}
      <NumericText
        value={deltaText}
        variant="numericXL"
        rawColor={liveColors.text}
        fontSize={deltaSize}
        monospaceDigits
        align="center"
        testID="live-delta-text"
      />
    </View>
  );

  const clockBlock = (
    <View
      style={styles.center}
      accessible
      accessibilityLabel={`${t('live.lapTime')} ${spokenNumber(initialClock)}`}
      testID="live-clock"
    >
      {label(t('live.lapTime'))}
      <AnimatedTextInput
        testID="live-clock-text"
        editable={false}
        pointerEvents="none"
        underlineColorAndroid="transparent"
        allowFontScaling={false}
        defaultValue={initialClock}
        animatedProps={clockProps}
        style={{
          color: liveColors.text,
          fontFamily: fontFamilies.numeric,
          fontSize: clockSize,
          lineHeight: Math.round(clockSize * 1.08),
          fontVariant: ['tabular-nums'],
          textAlign: 'center',
          padding: 0,
          minWidth: clockSize * 3.2,
          includeFontPadding: false,
        }}
      />
    </View>
  );

  const stat = (
    id: string,
    name: string,
    value: number | null,
    color: string = liveColors.text,
  ) => (
    <View
      style={styles.center}
      accessible
      accessibilityLabel={`${name} ${spokenNumber(formatTime(value, 2))}`}
      testID={id}
    >
      {label(name)}
      <NumericText
        value={formatTime(value, 2)}
        variant="numericL"
        rawColor={color}
        fontSize={smallSize}
        align="center"
        maxFontSizeMultiplier={1}
      />
    </View>
  );

  return (
    <Animated.View
      testID={testID}
      style={[styles.root, { padding: space(landscape ? 4 : 3) }, bgStyle, style]}
    >
      <View style={styles.topBar}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space(3) }}>
          <Text
            variant="headline"
            maxFontSizeMultiplier={1.3}
            style={{
              color: liveColors.text,
              fontSize: labelSize * 1.5,
              lineHeight: labelSize * 1.9,
            }}
            tabular
          >
            {lapLabel}
          </Text>
          {showSector ? (
            <Text
              variant="headline"
              maxFontSizeMultiplier={1.3}
              accessibilityLabel={t('live.sectorLong', { n: sector + 1 })}
              style={{
                color: liveColors.accent,
                fontSize: labelSize * 1.5,
                lineHeight: labelSize * 1.9,
              }}
              tabular
            >
              {t('live.sector', { n: sector + 1 })}
            </Text>
          ) : null}
        </View>
        <SignalIndicator quality={signal} hz={signalHz} size={Math.round(labelSize * 1.3)} onDark />
      </View>

      {landscape ? (
        <View style={styles.landscapeMain}>
          <View style={{ flex: 58 }}>{deltaBlock}</View>
          <View style={{ flex: 42 }}>{clockBlock}</View>
        </View>
      ) : (
        <View style={styles.portraitMain}>
          {deltaBlock}
          {clockBlock}
        </View>
      )}

      <View style={[styles.bottom, { gap: space(2) }]}>
        {stat(
          'live-last',
          t('live.last'),
          lastLapMs,
          lastLapIsBest ? liveColors.personalBest : liveColors.text,
        )}
        {stat('live-best', t('live.best'), bestLapMs, liveColors.personalBest)}
        {stat('live-predicted', t('live.predicted'), predictedMs)}
      </View>
    </Animated.View>
  );
}

/** Live typography cap: figures are sized to the viewport, never scaled further. */
export const LIVE_MAX_FONT_SCALE = typography.numericXL.maxFontSizeMultiplier;

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'space-between' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  landscapeMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  portraitMain: { flex: 1, justifyContent: 'space-evenly' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bottom: { flexDirection: 'row', alignItems: 'stretch' },
});
