import { useEffect, useRef, type ReactNode } from 'react';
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
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import type { SignalQuality } from '@/services/contracts';

import { mix, withAlpha } from '../color';
import { motionSprings } from '../motion/tokens';
import { formatDeltaMs, formatTime } from '../format';
import { useTheme } from '../theme';
import { FLASH_WHITE_AT } from '../liveFigures';
import { gaugeMetrics, HIT, liveColors, liveGauge, liveGlass, typography } from '../tokens';
import { NumericText, spokenNumber } from './NumericText';
import { DELTA_STEP_MS, SegmentedGauge } from './SegmentedGauge';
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
  /**
   * Layer drawn behind the figures (e.g. the line-crossing flash): full size, under the text,
   * so the figures always stay on top and readable.
   */
  underlay?: ReactNode;
  /** Segmented gauge under the delta: 24 ticks of 0.05 s, instant, no animation (default true). */
  deltaBar?: boolean;
  /**
   * Line-crossing flash opacity (shared value, 0 … `flashPeak`). While it is up every figure
   * turns white (DIRECTION §2.7): the best-lap violet never sits on the violet flash.
   */
  flash?: SharedValue<number>;
  /** Peak opacity of `flash` (default 0.9, `FLASH_PEAK` of the Live screen). */
  flashPeak?: number;
  /**
   * Short, sober celebration when `bestLapMs` improves on a previous best: the « Best » figure
   * pulses once and a violet border glows (default true). Never on the first lap.
   */
  celebrateBest?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Minimum tint as soon as there is a delta, so the colour reads at a glance. */
const MIN_TINT = 0.35;

/**
 * Gaps under half a gauge tick (25 ms, ticks are 50 ms) are noise on a replayed or very steady lap:
 * the background stays neutral, no ▲ / ▼ label, no gauge tick. The three always agree.
 */
export const LIVE_DEADBAND_MS = 25;

/** Background intensity −1 (slower, red) … 0 … +1 (faster, green). */
export function deltaIntensity(deltaMs: number | null, rangeMs = 1000): number {
  'worklet';
  if (deltaMs == null || !Number.isFinite(deltaMs) || Math.abs(deltaMs) < LIVE_DEADBAND_MS)
    return 0;
  const mag = Math.min(1, Math.abs(deltaMs) / Math.max(1, rangeMs));
  const v = MIN_TINT + (1 - MIN_TINT) * mag;
  return deltaMs < 0 ? v : -v;
}

/** Delta bar position −1 (slower, fills left) … 0 … +1 (faster, fills right). */
export function deltaBarValue(deltaMs: number | null, rangeMs = 1000): number {
  'worklet';
  if (deltaMs == null || !Number.isFinite(deltaMs)) return 0;
  return Math.max(-1, Math.min(1, -deltaMs / Math.max(1, rangeMs)));
}

/** Glide of the delta bar between two updates (ms): smooth at 10–25 Hz, never lagging behind. */
export const DELTA_BAR_GLIDE_MS = 220;
/** Best-lap celebration: pulse up, hold, fade (ms). */
export const BEST_PULSE_MS = { in: 140, hold: 700, out: 600 } as const;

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
  underlay,
  deltaBar = true,
  flash,
  flashPeak = 0.9,
  celebrateBest = true,
  style,
  testID = 'live-display',
}: LiveDisplayProps) {
  const { t } = useTranslation('common');
  const { space, fontFamilies, durations, radius } = useTheme();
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

  // ---- best-lap celebration (UI thread) ----
  const best = useSharedValue(0);
  const pulse = useSharedValue(1);
  const prevBest = useRef(bestLapMs);
  useEffect(() => {
    const prev = prevBest.current;
    prevBest.current = bestLapMs;
    if (!celebrateBest || prev == null || bestLapMs == null || !(bestLapMs < prev)) return;
    best.set(
      withSequence(
        withTiming(1, { duration: BEST_PULSE_MS.in }),
        withDelay(BEST_PULSE_MS.hold, withTiming(0, { duration: BEST_PULSE_MS.out })),
      ),
    );
    if (!reduced) {
      pulse.set(
        withSequence(
          withTiming(1.14, { duration: BEST_PULSE_MS.in }),
          withSpring(1, motionSprings['bouncy-sobre']),
        ),
      );
    }
  }, [bestLapMs, celebrateBest, reduced, best, pulse]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: best.get() }));
  const bestStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.get() }] }));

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

  // white-out of the coloured figures while the lap flash is up (UI thread)
  const zero = useSharedValue(0);
  const flashValue = flash ?? zero;
  const whiten = useAnimatedStyle(() => ({
    opacity: Math.min(1, flashValue.get() / (flashPeak * FLASH_WHITE_AT)),
  }));

  // ---- sizes from the viewport (figures fill the screen) ----
  const gap = space(3);
  const deltaSize = landscape
    ? Math.max(96, Math.min(height * 0.25, (width * 0.5 - space(14)) / 3.3))
    : Math.min(width / 3.1, height * 0.2);
  const clockSize = landscape
    ? Math.min(height * 0.145, (width * 0.5 - space(14)) / 4.2)
    : Math.min(width / 4, height * 0.12);
  const smallSize = landscape
    ? Math.max(32, Math.min(height * 0.09, width / 24))
    : Math.min(width / 9.5, height * 0.06);
  // labels are never under 14 pt on Live
  const labelSize = Math.max(14, Math.round(smallSize * 0.42));

  const deltaText = deltaMs == null ? '—' : formatDeltaMs(deltaMs, 2);
  // the gauge only moves when the delta crosses a tick: quantised, so the memoised gauge skips
  // the renders of the 25 Hz GPS updates in between
  const gaugeDelta = deltaMs == null ? null : Math.round(deltaMs / DELTA_STEP_MS) * DELTA_STEP_MS;
  const lapLabel = lapN > 0 ? t('live.lapN', { n: lapN }) : t('live.waiting');
  const showSector = sectorCount > 1 && lapN > 0;
  const direction =
    deltaMs == null || Math.abs(deltaMs) < LIVE_DEADBAND_MS
      ? null
      : deltaMs < 0
        ? { glyph: '▲', text: t('live.fasterLabel') }
        : { glyph: '▼', text: t('live.slowerLabel') };

  const glass = {
    backgroundColor: liveGlass.fill,
    borderColor: liveGlass.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space(3),
  } as const;

  const label = (s2: string) => (
    <Text
      variant="label"
      maxFontSizeMultiplier={1.3}
      style={{ color: liveColors.text, fontSize: labelSize, lineHeight: labelSize * 1.25 }}
    >
      {s2}
    </Text>
  );

  const deltaBlock = (
    <View
      style={[styles.center, { flex: 3 }]}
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
      {deltaBar ? (
        <View
          testID="live-delta-bar"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ alignSelf: 'stretch', marginTop: space(1) }}
        >
          <SegmentedGauge
            deltaMs={gaugeDelta}
            stretch
            onDark
            height={gaugeMetrics.liveHeight}
            accessibilityLabel={t('live.delta')}
            testID="live-delta-gauge"
          />
        </View>
      ) : null}
      {direction ? (
        <Text
          variant="label"
          style={{ color: liveColors.text, fontSize: labelSize, marginTop: space(1) }}
          testID="live-direction"
        >
          {`${direction.glyph} ${direction.text}`}
        </Text>
      ) : null}
    </View>
  );

  const clockBlock = (
    <View
      style={[styles.center, { flex: 2, paddingTop: space(2) }]}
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
    animated?: boolean,
  ) => {
    const text = formatTime(value, 2);
    const coloured = color !== liveColors.text;
    return (
      <Animated.View
        style={[styles.statCell, animated ? bestStyle : null]}
        accessible
        accessibilityLabel={`${name} ${spokenNumber(text)}`}
        testID={id}
      >
        {animated ? (
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: space(3),
                backgroundColor: withAlpha(liveColors.personalBest, 0.22),
              },
              ringStyle,
            ]}
          />
        ) : null}
        {label(name)}
        <View>
          <NumericText
            value={text}
            variant="numericM"
            rawColor={color}
            fontSize={smallSize}
            maxFontSizeMultiplier={1}
            testID={`${id}-text`}
          />
          {coloured ? (
            // same figure in white, fading in with the flash: white on every flash colour
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, whiten]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              testID={`${id}-white`}
            >
              <NumericText
                value={text}
                variant="numericM"
                rawColor={liveColors.text}
                fontSize={smallSize}
                maxFontSizeMultiplier={1}
              />
            </Animated.View>
          ) : null}
        </View>
      </Animated.View>
    );
  };

  const sectorIndicators = showSector ? (
    <View style={{ gap: space(2) }} testID="live-sectors">
      {Array.from({ length: sectorCount }, (_, i) => {
        const current = i === sector;
        return (
          <View
            key={i}
            accessible
            accessibilityLabel={t('live.sectorLong', { n: i + 1 })}
            accessibilityState={{ selected: current }}
            testID={`live-sector-${i + 1}`}
            style={{
              minHeight: HIT,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radius.sm,
              backgroundColor: current ? liveColors.text : 'transparent',
              borderBottomWidth: current ? 0 : 4,
              borderBottomColor: liveGauge.off,
            }}
          >
            <Text
              variant="headline"
              maxFontSizeMultiplier={1.3}
              style={{
                color: current ? liveColors.neutral : liveColors.text,
                fontSize: Math.max(16, labelSize * 1.2),
              }}
              tabular
            >
              {t('live.sector', { n: i + 1 })}
            </Text>
          </View>
        );
      })}
    </View>
  ) : null;

  const lastCell = stat(
    'live-last',
    t('live.last'),
    lastLapMs,
    lastLapIsBest ? liveColors.personalBest : liveColors.text,
  );
  const bestCell = stat('live-best', t('live.best'), bestLapMs, liveColors.personalBest, true);
  const predictedCell = stat('live-predicted', t('live.predicted'), predictedMs);

  return (
    <Animated.View
      testID={testID}
      style={[styles.root, { padding: space(landscape ? 4 : 3) }, bgStyle, style]}
    >
      {underlay ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {underlay}
        </View>
      ) : null}
      <Animated.View
        pointerEvents="none"
        testID="live-best-ring"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          StyleSheet.absoluteFill,
          { borderWidth: space(1.5), borderColor: liveColors.personalBest },
          ringStyle,
        ]}
      />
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
                color: liveColors.text,
                fontSize: labelSize * 1.5,
                lineHeight: labelSize * 1.9,
              }}
              tabular
            >
              {`· ${t('live.sector', { n: sector + 1 })}`}
            </Text>
          ) : null}
        </View>
        <SignalIndicator quality={signal} hz={signalHz} size={Math.round(labelSize * 1.3)} onDark />
      </View>

      {landscape ? (
        <View style={[styles.landscapeMain, { gap }]}>
          <View style={[glass, { flex: 1, justifyContent: 'space-between' }]}>
            {lastCell}
            {bestCell}
            {predictedCell}
          </View>
          <View style={[glass, { flex: 2, justifyContent: 'space-between' }]}>
            {deltaBlock}
            {clockBlock}
          </View>
          <View style={[glass, { flex: 1, justifyContent: 'center' }]}>
            {sectorIndicators ?? <View />}
          </View>
        </View>
      ) : (
        <>
          <View style={styles.portraitMain}>
            {deltaBlock}
            {clockBlock}
          </View>
          {sectorIndicators ? (
            <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
              {sectorIndicators}
            </View>
          ) : null}
          <View style={[styles.bottom, { gap: space(2) }]}>
            {lastCell}
            {bestCell}
            {predictedCell}
          </View>
        </>
      )}
    </Animated.View>
  );
}

/** Live typography cap: figures are sized to the viewport, never scaled further. */
export const LIVE_MAX_FONT_SCALE = typography.numericXL.maxFontSizeMultiplier;

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'space-between' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  landscapeMain: { flex: 1, flexDirection: 'row', alignItems: 'stretch' },
  portraitMain: { flex: 1, justifyContent: 'space-evenly' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  statCell: { alignItems: 'flex-start', justifyContent: 'center' },
  bottom: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-around' },
});
