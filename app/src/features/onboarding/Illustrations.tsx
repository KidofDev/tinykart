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

import { useMotion, useTheme, withAlpha } from '@/design';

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

function ChronoArt({ size }: { size: number }) {
  const theme = useTheme();
  const t = useLoop(2400);
  const hand = useAnimatedStyle(() => ({ transform: [{ rotate: `${t.get() * 360}deg` }] }));
  const c = theme.colors;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 200 200">
        {/* track ribbon behind the stopwatch */}
        <Path
          d="M20 150 C 50 110, 90 175, 120 140 S 175 120, 185 150"
          stroke={withAlpha(c.accent, 0.35)}
          strokeWidth={14}
          strokeLinecap="round"
          fill="none"
        />
        <Rect x={88} y={22} width={24} height={14} rx={4} fill={c.text} />
        <Circle cx={100} cy={105} r={62} fill={c.surface} stroke={c.text} strokeWidth={8} />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i * Math.PI) / 6;
          return (
            <Line
              key={i}
              x1={100 + Math.sin(a) * 50}
              y1={105 - Math.cos(a) * 50}
              x2={100 + Math.sin(a) * (i % 3 === 0 ? 40 : 45)}
              y2={105 - Math.cos(a) * (i % 3 === 0 ? 40 : 45)}
              stroke={c.textDim}
              strokeWidth={i % 3 === 0 ? 4 : 2}
              strokeLinecap="round"
            />
          );
        })}
        <Circle cx={100} cy={105} r={6} fill={c.accent} />
      </Svg>
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: 0,
            top: 0,
            width: size,
            height: size,
            // hand rotates around the dial centre (100, 105 in the 200 viewBox)
            transformOrigin: ['50%', '52.5%', 0],
          },
          hand,
        ]}
      >
        <Svg width={size} height={size} viewBox="0 0 200 200">
          <Line
            x1={100}
            y1={105}
            x2={100}
            y2={58}
            stroke={c.accent}
            strokeWidth={6}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

function Bar({
  x,
  h,
  color,
  t,
  delay,
}: {
  x: number;
  h: number;
  color: string;
  t: SharedValue<number>;
  delay: number;
}) {
  // bars grow in turn, hold, then shrink back (a "lap after lap" rhythm)
  const style = useAnimatedStyle(() => {
    const p = t.get();
    const local = Math.min(1, Math.max(0, (p - delay) * 4));
    const k = p > 0.85 ? Math.max(0.15, (1 - p) / 0.15) : 0.15 + 0.85 * local;
    return { height: `${h * k}%` };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          bottom: '18%',
          left: `${x}%`,
          width: '11%',
          borderRadius: 6,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

function AnalysisArt({ size }: { size: number }) {
  const theme = useTheme();
  const { reduced } = useMotion();
  const loop = useLoop(3200);
  const still = useSharedValue(1);
  const t = reduced ? still : loop;
  const c = theme.colors;
  const bars = [
    { h: 42, color: c.slower },
    { h: 55, color: c.textDim },
    { h: 50, color: c.faster },
    { h: 66, color: c.faster },
    { h: 60, color: c.personalBest },
  ];
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 200 200">
        <Rect x={14} y={24} width={172} height={152} rx={18} fill={c.surface} />
        <Line x1={30} y1={146} x2={170} y2={146} stroke={c.border} strokeWidth={3} />
        <Path
          d="M30 70 L 60 88 L 90 64 L 120 76 L 150 50 L 170 58"
          stroke={c.accent}
          strokeWidth={4}
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </Svg>
      {bars.map((b, i) => (
        <Bar key={i} x={20 + i * 13.5} h={b.h * 0.6} color={b.color} t={t} delay={i * 0.1} />
      ))}
    </View>
  );
}

function ProgressArt({ size }: { size: number }) {
  const theme = useTheme();
  const t = useLoop(1800);
  const pulse = useAnimatedStyle(() => {
    const p = t.get();
    const k = 1 + 0.08 * Math.sin(p * Math.PI * 2);
    return { transform: [{ scale: k }] };
  });
  const c = theme.colors;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 200 200">
        {/* three steps going up: session after session */}
        <Rect x={22} y={130} width={46} height={46} rx={8} fill={c.surfaceAlt} />
        <Rect x={77} y={100} width={46} height={76} rx={8} fill={c.surface} />
        <Rect x={132} y={70} width={46} height={106} rx={8} fill={withAlpha(c.accent, 0.3)} />
        <Path
          d="M30 118 L 100 86 L 150 58"
          stroke={c.faster}
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray="10 8"
          fill="none"
        />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: size * 0.6, top: size * 0.08 }, pulse]}>
        <Svg width={size * 0.3} height={size * 0.3} viewBox="0 0 60 60">
          <Path d="M16 8 H44 V22 C44 32 37 38 30 38 C23 38 16 32 16 22 Z" fill={c.personalBest} />
          <Path
            d="M16 12 H8 C8 22 12 26 18 27 M44 12 H52 C52 22 48 26 42 27"
            stroke={c.personalBest}
            strokeWidth={4}
            fill="none"
          />
          <Rect x={26} y={38} width={8} height={8} fill={c.personalBest} />
          <Rect x={18} y={46} width={24} height={6} rx={2} fill={c.personalBest} />
        </Svg>
      </Animated.View>
    </View>
  );
}

export function WelcomeArt({ kind, size = 200 }: { kind: WelcomeArtKind; size?: number }) {
  const appear = useAppear();
  return (
    <Animated.View style={appear} {...hidden} testID={`onboarding-art-${kind}`}>
      {kind === 'chrono' ? (
        <ChronoArt size={size} />
      ) : kind === 'analysis' ? (
        <AnalysisArt size={size} />
      ) : (
        <ProgressArt size={size} />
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
