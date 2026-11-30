import { useEffect, useState, type ReactNode } from 'react';
import type { ViewStyle } from 'react-native';
import {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type AnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

import { motionDurations } from './durations';
import { motionCurves, motionSprings } from './tokens';
import { useMotion } from './useMotion';

export interface SheetTransitionState {
  /** Keep the sheet (its Modal) mounted while this is true: it stays up during the exit. */
  mounted: boolean;
  /** 0 hidden … 1 shown (UI thread). */
  progress: SharedValue<number>;
  /** Panel: slides up from `distance` pt below; fades in place under Reduce Motion. */
  panelStyle: AnimatedStyle<ViewStyle>;
  /** Backdrop (scrim): fades with the panel. */
  backdropStyle: AnimatedStyle<ViewStyle>;
}

/**
 * Enter / exit of a bottom sheet. Opening uses the gentle spring (no visible overshoot),
 * closing a short accelerating timing so the sheet leaves fast. The sheet stays mounted until
 * its exit has finished.
 */
export function useSheetTransition(visible: boolean, distance: number): SheetTransitionState {
  const { reduced } = useMotion();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  // Mount before entering (adjusting state during render, React docs pattern).
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      progress.set(
        reduced
          ? withTiming(1, { duration: motionDurations.standard, easing: motionCurves.decelerate })
          : withSpring(1, { ...motionSprings.gentle, overshootClamping: true }),
      );
    } else {
      progress.set(
        withTiming(
          0,
          { duration: motionDurations.standard, easing: motionCurves.accelerate },
          (finished) => {
            'worklet';
            if (finished) runOnJS(setMounted)(false);
          },
        ),
      );
    }
  }, [visible, reduced, progress]);

  const panelStyle = useAnimatedStyle(() =>
    reduced
      ? { opacity: progress.get(), transform: [{ translateY: 0 }] }
      : { opacity: 1, transform: [{ translateY: (1 - progress.get()) * distance }] },
  );
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));

  return { mounted, progress, panelStyle, backdropStyle };
}

/** Render-prop form of `useSheetTransition`, for sheets that are not the design `Sheet`. */
export function SheetTransition({
  visible,
  distance,
  children,
}: {
  visible: boolean;
  distance: number;
  children: (state: SheetTransitionState) => ReactNode;
}) {
  const state = useSheetTransition(visible, distance);
  return <>{children(state)}</>;
}
