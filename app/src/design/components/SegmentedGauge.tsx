/**
 * SegmentedGauge — the signature of the « Cockpit » direction (.design/DIRECTION.md §4,
 * .design/GUIDE.md §5): a row of flat ticks, lit = semantic colour, unlit = `surfaceAlt`.
 * No halo, no gradient, no blur: the state reads from the lit / unlit contrast.
 *
 * Two modes:
 * - **level** (`value` 0-1): battery, GPS signal, lap progression; 5 to 16 ticks, the lit count
 *   carries the meaning and the colour confirms it.
 * - **delta** (`deltaMs`): 24 ticks centred on zero, 12 each side, 0.05 s per tick (saturates at
 *   ±0.6 s). Faster (negative delta) fills to the RIGHT, slower to the LEFT. The signed figure and
 *   ▲ / ▼ stay next to it (the colour never carries the meaning alone).
 *
 * Calm screens light the ticks in (100 ms each, 12 ms apart, ≤ 400 ms in all; `animateIn`).
 * On Live (`onDark`): white ticks, never animated, updated instantly (10 Hz at most upstream).
 */
import { memo, useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import type { SignalQuality } from '@/services/contracts';

import { motionDurations } from '../motion/durations';
import { useMotion } from '../motion/useMotion';
import { decimalSeparator, formatDeltaMs, PLACEHOLDER } from '../format';
import { useTheme } from '../theme';
import { gaugeMetrics, liveGauge } from '../tokens';
import { spokenNumber } from './NumericText';

/** Ticks of the delta gauge (12 each side of zero) and the delta covered by one tick. */
export const DELTA_SEGMENTS = 24;
export const DELTA_STEP_MS = 50;
/** Entry of one tick, and the offset between two ticks (calm screens). */
export const GAUGE_TICK_MS = 100;
export const GAUGE_STAGGER_MS = 12;
/** The whole entry never lasts longer than this. */
export const GAUGE_ENTRY_MAX_MS = motionDurations.emphasis;

export type GaugeTone = 'accent' | 'faster' | 'slower' | 'good' | 'fair' | 'poor' | 'neutral';

/** Lit ticks of a level gauge: `value` 0-1 over `segments`, any value above 0 lights at least one. */
export function levelLitCount(value: number | null | undefined, segments: number): number {
  if (value == null || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(segments, Math.max(1, Math.ceil(Math.min(1, value) * segments - 1e-9)));
}

export interface DeltaLit {
  /** which side is lit: faster (right of the centre), slower (left), none (zero / unknown) */
  side: 'faster' | 'slower' | null;
  /** lit ticks on that side, 0 … segments / 2 */
  count: number;
}

/** Ticks lit by a delta (ms, negative = faster): `round(|delta| / stepMs)`, saturating at half. */
export function deltaLit(
  deltaMs: number | null | undefined,
  segments = DELTA_SEGMENTS,
  stepMs = DELTA_STEP_MS,
): DeltaLit {
  if (deltaMs == null || !Number.isFinite(deltaMs)) return { side: null, count: 0 };
  const count = Math.min(Math.floor(segments / 2), Math.round(Math.abs(deltaMs) / stepMs));
  if (count === 0) return { side: null, count: 0 };
  return { side: deltaMs < 0 ? 'faster' : 'slower', count };
}

/** Per-tick lit flags (left → right) of a delta gauge. */
export function deltaTicks(
  deltaMs: number | null | undefined,
  segments = DELTA_SEGMENTS,
): boolean[] {
  const { side, count } = deltaLit(deltaMs, segments);
  const mid = Math.floor(segments / 2);
  return Array.from({ length: segments }, (_, i) =>
    side === 'faster'
      ? i >= mid && i < mid + count
      : side === 'slower'
        ? i < mid && i >= mid - count
        : false,
  );
}

/** Battery gauge: 8 ticks; accent while charging, `poor` under 15 %, `fair` under 30 %, else `good`. */
export const BATTERY_SEGMENTS = 8;
export function batteryGauge(
  pct: number | null | undefined,
  charging = false,
): { value: number; tone: GaugeTone } {
  if (pct == null || !Number.isFinite(pct)) return { value: 0, tone: 'neutral' };
  const level = Math.max(0, Math.min(100, pct));
  return {
    value: level / 100,
    tone: charging ? 'accent' : level < 15 ? 'poor' : level < 30 ? 'fair' : 'good',
  };
}

/** GPS signal gauge: 5 ticks (good 5, fair 3, poor 1, none 0), tone from the quality. */
export const SIGNAL_SEGMENTS = 5;
export function signalGauge(quality: SignalQuality): { value: number; tone: GaugeTone } {
  switch (quality) {
    case 'good':
      return { value: 1, tone: 'good' };
    case 'fair':
      return { value: 3 / SIGNAL_SEGMENTS, tone: 'fair' };
    case 'poor':
      return { value: 1 / SIGNAL_SEGMENTS, tone: 'poor' };
    default:
      return { value: 0, tone: 'neutral' };
  }
}

/** Spoken value of a level gauge: « 12 % » (the lit count is not meaningful out of context). */
export function levelValueText(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return PLACEHOLDER;
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)} %`;
}

/** Spoken value of a delta gauge: signed seconds with the locale separator, « -0,10 s » in French. */
export function deltaValueText(deltaMs: number | null | undefined, locale?: string): string {
  if (deltaMs == null || !Number.isFinite(deltaMs)) return PLACEHOLDER;
  const n = spokenNumber(formatDeltaMs(deltaMs, 2));
  return `${decimalSeparator(locale) === ',' ? n.replace('.', ',') : n} s`;
}

interface CommonProps {
  /** Lit colour (level mode; the delta mode takes `faster` / `slower` from the sign). */
  tone?: GaugeTone;
  /** Tick height in pt (default 16; 6 to 16 in the app, 28 on Live). */
  height?: number;
  /** Tick width in pt (default 8). Ignored with `stretch`. */
  tickWidth?: number;
  /** Ticks share the width of the parent instead of having a fixed width. */
  stretch?: boolean;
  /** Live: white lit ticks over the Live background, never animated. */
  onDark?: boolean;
  /**
   * Unlit tick colour: `surfaceAlt` on cards (default); `textFaint` on the page background, where
   * `surfaceAlt` would be ~1.1:1 (progress of the onboarding).
   */
  off?: 'surfaceAlt' | 'textFaint';
  /** Light the ticks in at mount only (calm screens; off under Reduce Motion and on Live). Later
   *  changes are instant. */
  animateIn?: boolean;
  /** What the gauge measures (« Battery », « GPS signal », « Delta »): required, the ticks say nothing. */
  accessibilityLabel: string;
  /** Spoken value; default « 12 % » (level) or the signed delta in seconds (« -0,10 s »). */
  valueText?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export type SegmentedGaugeProps = CommonProps &
  (
    | {
        /** 0-1. */
        value: number | null | undefined;
        /** Number of ticks (default 8; 5 to 16 for level gauges). */
        segments?: number;
        deltaMs?: undefined;
      }
    | {
        /** Delta in ms, negative = faster than the reference; null = unknown (no tick lit). */
        deltaMs: number | null | undefined;
        /** Ticks (default 24, even). */
        segments?: number;
        value?: undefined;
      }
  );

/**
 * Memoised: on Live the delta arrives at the GPS rate (up to 25 Hz) but only changes the gauge when
 * it crosses a tick (50 ms), so most updates re-render nothing here.
 */
export const SegmentedGauge = memo(function SegmentedGauge(props: SegmentedGaugeProps) {
  const {
    tone,
    height = gaugeMetrics.height,
    tickWidth = gaugeMetrics.tickWidth,
    stretch = false,
    onDark = false,
    off: offTone = 'surfaceAlt',
    animateIn = false,
    accessibilityLabel,
    style,
    testID,
  } = props;
  const { colors, radius } = useTheme();
  const { i18n } = useTranslation();
  const { reduced } = useMotion();
  const isDelta = props.deltaMs !== undefined;
  const segments = props.segments ?? (isDelta ? DELTA_SEGMENTS : BATTERY_SEGMENTS);

  const lit: boolean[] = isDelta
    ? deltaTicks(props.deltaMs, segments)
    : (() => {
        const n = levelLitCount(props.value, segments);
        return Array.from({ length: segments }, (_, i) => i < n);
      })();

  const resolved: GaugeTone = isDelta
    ? (deltaLit(props.deltaMs, segments).side ?? 'neutral')
    : (tone ?? 'accent');
  const toneColors: Record<GaugeTone, string> = {
    accent: colors.accent,
    faster: colors.faster,
    slower: colors.slower,
    good: colors.signalGood,
    fair: colors.signalFair,
    poor: colors.signalPoor,
    neutral: colors.text,
  };
  const on = onDark ? liveGauge.on : toneColors[resolved];
  const off = onDark ? liveGauge.off : colors[offTone];

  // entry, decided once at mount (like FadeIn): from the left (level) or from the zero outward
  // (delta); never on Live, never under Reduce Motion. Ticks lit later appear at once.
  const [entry] = useState(() => ({ on: animateIn && !onDark && !reduced, lit: lit.slice() }));
  const mid = Math.floor(segments / 2);
  const order = (i: number) => (isDelta ? (i >= mid ? i - mid : mid - 1 - i) : i);
  const span = isDelta ? mid : segments;
  const stagger = Math.min(
    GAUGE_STAGGER_MS,
    span > 1 ? (GAUGE_ENTRY_MAX_MS - GAUGE_TICK_MS) / (span - 1) : GAUGE_STAGGER_MS,
  );

  const litCount = lit.filter(Boolean).length;
  const text =
    props.valueText ??
    (isDelta ? deltaValueText(props.deltaMs, i18n.language) : levelValueText(props.value));
  const a11y = isDelta
    ? { accessibilityRole: 'image' as const, accessibilityValue: { text } }
    : {
        accessibilityRole: 'progressbar' as const,
        accessibilityValue: { min: 0, max: segments, now: litCount, text },
      };

  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      {...a11y}
      testID={testID}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: gaugeMetrics.gap }, style]}
    >
      {lit.map((isOn, i) => {
        const box: ViewStyle = {
          height,
          borderRadius: radius.xs,
          ...(stretch ? { flex: 1 } : { width: tickWidth }),
        };
        const id = testID ? `${testID}-tick-${i}` : undefined;
        return entry.on && entry.lit[i] && isOn ? (
          <EnteringTick
            key={i}
            box={box}
            on={on}
            off={off}
            delay={order(i) * stagger}
            testID={id}
          />
        ) : (
          <View key={i} testID={id} style={[box, { backgroundColor: isOn ? on : off }]} />
        );
      })}
    </View>
  );
});

/** A lit tick that fades from unlit to lit (UI thread). */
function EnteringTick({
  box,
  on,
  off,
  delay,
  testID,
}: {
  box: ViewStyle;
  on: string;
  off: string;
  delay: number;
  testID?: string;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withDelay(delay, withTiming(1, { duration: GAUGE_TICK_MS })));
  }, [p, delay]);
  const lit = useAnimatedStyle(() => ({ opacity: p.get() }));
  return (
    <View testID={testID} style={[box, { backgroundColor: off, overflow: 'hidden' }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: on }, lit]} />
    </View>
  );
}
