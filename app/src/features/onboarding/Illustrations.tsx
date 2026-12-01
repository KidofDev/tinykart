/**
 * Original onboarding illustrations (SVG + Reanimated). Decorative: hidden from screen readers.
 * Under Reduce Motion every loop is replaced by a static drawing that simply fades in.
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import { useTranslation } from 'react-i18next';

import {
  Badge,
  decimalSeparator,
  MINUS,
  NumericText,
  SegmentedGauge,
  useMotion,
  useTheme,
  withAlpha,
} from '@/design';

export type WelcomeArtKind = 'chrono' | 'analysis' | 'progress';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** 0 → 1 looping clock (static 0 under Reduce Motion). */
function useLoop(durationMs: number, delayMs = 0): SharedValue<number> {
  const { reduced } = useMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduced) {
      t.set(0);
      return;
    }
    t.set(
      withDelay(
        delayMs,
        withRepeat(withTiming(1, { duration: durationMs, easing: Easing.linear }), -1, false),
      ),
    );
  }, [reduced, durationMs, delayMs, t]);
  return t;
}

/** Fades the drawing in once (the only motion kept under Reduce Motion). */
function useAppear() {
  const o = useSharedValue(0);
  useEffect(() => {
    o.set(withTiming(1, { duration: 400 }));
  }, [o]);
  return useAnimatedStyle(() => ({ opacity: o.get() }));
}

/** Cockpit card shared by the three welcome illustrations (decorative). */
function ArtCard({ width, children }: { width: number; children: React.ReactNode }) {
  const { colors, radius } = useTheme();
  return (
    <View
      style={{
        width,
        height: Math.round(width * 0.62),
        borderRadius: radius.md,
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}

/** Slide 1: the live delta (signed figure + centred gauge) over the lap time. */
function ChronoArt({ width }: { width: number }) {
  const sep = decimalSeparator();
  return (
    <ArtCard width={width}>
      <NumericText value={`${MINUS}0${sep}214`} variant="numericXL" color="faster" />
      <SegmentedGauge
        deltaMs={-214}
        height={20}
        tickWidth={Math.floor((width - 48) / 24) - 2}
        accessibilityLabel=""
      />
      <NumericText value={`0:42${sep}318`} variant="numericL" />
    </ArtCard>
  );
}

/** Slide 2: a track coloured by speed with two numbered sector marks. */
function AnalysisArt({ width }: { width: number }) {
  const { colors } = useTheme();
  const w = width - 32;
  const h = Math.round(width * 0.62) - 32;
  const seg = (d: string, color: string) => (
    <Path d={d} stroke={color} strokeWidth={6} strokeLinecap="round" fill="none" />
  );
  return (
    <ArtCard width={width}>
      <Svg width={w} height={h} viewBox="0 0 300 160">
        {seg('M30 80 C 70 40, 130 30, 190 28', colors.faster)}
        {seg('M190 28 C 250 28, 280 60, 270 90', colors.warning)}
        {seg('M270 90 C 262 120, 220 130, 190 118 C 150 104, 110 112, 30 80', colors.slower)}
        <Rect x={266} y={74} width={5} height={32} fill={colors.text} />
        <Circle cx={110} cy={36} r={11} fill={colors.bg} stroke={colors.text} strokeWidth={3} />
        <Circle cx={190} cy={118} r={11} fill={colors.bg} stroke={colors.text} strokeWidth={3} />
      </Svg>
    </ArtCard>
  );
}

const PROGRESS_POINTS: readonly (readonly [number, number])[] = [
  [0.02, 0.85],
  [0.16, 0.7],
  [0.3, 0.6],
  [0.44, 0.66],
  [0.58, 0.42],
  [0.72, 0.34],
  [0.86, 0.2],
  [0.98, 0.12],
];

/** Slide 3: best lap of each session (square markers), the last one is the record. */
function ProgressArt({ width }: { width: number }) {
  const { colors } = useTheme();
  const { t } = useTranslation('onboarding');
  const w = width - 48;
  const h = Math.round(width * 0.62) - 80;
  const xy = PROGRESS_POINTS.map(([x, y]) => [Math.round(x * w), Math.round(y * h)] as const);
  return (
    <ArtCard width={width}>
      <Svg width={w + 12} height={h + 12} viewBox={`-6 -6 ${w + 12} ${h + 12}`}>
        <Path
          d={`M${xy.map(([x, y]) => `${x},${y}`).join(' L')}`}
          stroke={colors.accent}
          strokeWidth={3}
          fill="none"
        />
        {xy.map(([x, y], i) => {
          const last = i === xy.length - 1;
          return (
            <Rect
              key={i}
              x={x - 5}
              y={y - 5}
              width={10}
              height={10}
              fill={last ? colors.personalBest : colors.surface}
              stroke={last ? colors.personalBest : colors.accent}
              strokeWidth={2}
            />
          );
        })}
      </Svg>
      <Badge label={t('welcome.record')} tone="best" glyph="▲" />
    </ArtCard>
  );
}

/** Welcome illustration: a Cockpit card `size` wide. Fades in once; no loop (Reduce Motion safe). */
export function WelcomeArt({ kind, size = 200 }: { kind: WelcomeArtKind; size?: number }) {
  const appear = useAppear();
  return (
    <Animated.View style={appear} {...hidden} testID={`onboarding-art-${kind}`}>
      {kind === 'chrono' ? (
        <ChronoArt width={size} />
      ) : kind === 'analysis' ? (
        <AnalysisArt width={size} />
      ) : (
        <ProgressArt width={size} />
      )}
    </Animated.View>
  );
}

function Wave({ t, size, color }: { t: SharedValue<number>; size: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const p = t.get();
    return { opacity: 0.7 * (1 - p), transform: [{ scale: 0.35 + 0.65 * p }] };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 3,
          borderColor: color,
        },
        style,
      ]}
    />
  );
}

/**
 * Radio waves around the KartBox while searching. `active=false` (or Reduce Motion) draws still
 * rings that fade in and out gently instead of expanding.
 */
export function RadioWaves({
  active,
  connected = false,
  size = 160,
}: {
  active: boolean;
  connected?: boolean;
  size?: number;
}) {
  const theme = useTheme();
  const { reduced } = useMotion();
  const w1 = useLoop(1800, 0);
  const w2 = useLoop(1800, 600);
  const w3 = useLoop(1800, 1200);
  const fade = useSharedValue(1);
  useEffect(() => {
    if (reduced && active) {
      fade.set(withRepeat(withTiming(0.4, { duration: 900 }), -1, true));
    } else {
      fade.set(withTiming(1, { duration: 200 }));
    }
  }, [reduced, active, fade]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const color = connected ? theme.colors.faster : theme.colors.accent;
  return (
    <View
      {...hidden}
      testID="pairing-waves"
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      {active && !reduced ? (
        <>
          <Wave t={w1} size={size} color={color} />
          <Wave t={w2} size={size} color={color} />
          <Wave t={w3} size={size} color={color} />
        </>
      ) : (
        <Animated.View
          style={[
            {
              position: 'absolute',
              width: size * 0.8,
              height: size * 0.8,
              borderRadius: size * 0.4,
              borderWidth: 3,
              borderColor: withAlpha(color, 0.5),
            },
            fadeStyle,
          ]}
        />
      )}
      <Svg width={size * 0.42} height={size * 0.42} viewBox="0 0 60 60">
        <Rect x={8} y={14} width={44} height={34} rx={8} fill={theme.colors.surface} />
        <Rect
          x={8}
          y={14}
          width={44}
          height={34}
          rx={8}
          fill="none"
          stroke={color}
          strokeWidth={3}
        />
        <Line x1={44} y1={14} x2={50} y2={4} stroke={color} strokeWidth={3} strokeLinecap="round" />
        <Circle
          cx={22}
          cy={31}
          r={4}
          fill={connected ? theme.colors.faster : theme.colors.textDim}
        />
        <Rect x={30} y={28} width={14} height={6} rx={3} fill={theme.colors.textDim} />
      </Svg>
    </View>
  );
}

/** Phone in a handlebar mount, landscape, screen facing the driver. */
export function PhoneMountArt({ size = 180 }: { size?: number }) {
  const theme = useTheme();
  const appear = useAppear();
  const c = theme.colors;
  return (
    <Animated.View style={appear} {...hidden} testID="onboarding-art-mount">
      <Svg width={size} height={size * 0.7} viewBox="0 0 200 140">
        {/* steering wheel arc */}
        <Path
          d="M20 120 C 40 60, 160 60, 180 120"
          stroke={c.textDim}
          strokeWidth={12}
          strokeLinecap="round"
          fill="none"
        />
        <Rect x={92} y={78} width={16} height={34} rx={4} fill={c.border} />
        {/* clamp */}
        <Rect x={70} y={70} width={60} height={12} rx={4} fill={c.text} />
        {/* phone, landscape */}
        <G>
          <Rect x={40} y={18} width={120} height={58} rx={10} fill={c.text} />
          <Rect x={48} y={24} width={104} height={46} rx={6} fill={c.bg} />
          <Rect x={60} y={36} width={50} height={14} rx={3} fill={c.accent} />
          <Rect x={60} y={54} width={30} height={6} rx={3} fill={c.faster} />
          <Rect x={118} y={36} width={24} height={24} rx={4} fill={c.surfaceAlt} />
        </G>
      </Svg>
    </Animated.View>
  );
}
