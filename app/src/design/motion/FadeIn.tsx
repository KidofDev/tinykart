import { useEffect, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { motionDurations } from './durations';
import { ENTER_OFFSET, motionCurves, staggerDelay } from './tokens';
import { useMotion } from './useMotion';

export interface FadeInProps {
  children: ReactNode;
  /** Delay before entering (ms). */
  delayMs?: number;
  /** Vertical entry offset (pt, default 12). Ignored under Reduce Motion (fade only). */
  offset?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Enters once, on mount: fades in while rising `offset` pt (UI thread). Under Reduce Motion
 * it only fades. Later re-renders never replay it.
 */
export function FadeIn({
  children,
  delayMs = 0,
  offset = ENTER_OFFSET,
  style,
  testID,
}: FadeInProps) {
  const { reduced } = useMotion();
  // the entry is decided once, at mount
  const [entry] = useState(() => ({ delay: delayMs, dy: reduced ? 0 : offset, reduced }));
  const p = useSharedValue(0);

  useEffect(() => {
    p.set(
      withDelay(
        entry.delay,
        withTiming(1, { duration: motionDurations.standard, easing: motionCurves.decelerate }),
      ),
    );
  }, [p, entry]);

  const animated = useAnimatedStyle(() =>
    entry.reduced
      ? { opacity: p.get() }
      : { opacity: p.get(), transform: [{ translateY: (1 - p.get()) * entry.dy }] },
  );

  return (
    <Animated.View style={[style, animated]} testID={testID}>
      {children}
    </Animated.View>
  );
}

/** Wrap list items: they enter in cascade (index × 40 ms, capped at 8 items). */
export function FadeInItem({
  index,
  delayMs,
  children,
  ...rest
}: { index: number; children: ReactNode } & Omit<FadeInProps, 'children'>) {
  return (
    <FadeIn delayMs={delayMs ?? staggerDelay(index)} {...rest}>
      {children}
    </FadeIn>
  );
}
