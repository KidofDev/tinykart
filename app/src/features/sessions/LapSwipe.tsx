/**
 * Horizontal swipe on the analysis area (chart + map) to move to the previous / next lap.
 * Vertical moves fail the gesture quickly so the page keeps scrolling normally.
 */
import type { ReactNode } from 'react';
import { View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from 'react-native-gesture-handler';

import type { Lap } from '@chrono/timing-core';

/** Minimum horizontal travel (pt) for a swipe to change the lap. */
export const SWIPE_MIN_PX = 48;

/** Lap number after a step of `dir` (-1 previous, +1 next), clamped to the list. */
export function stepLap(laps: readonly Lap[], current: number | null, dir: -1 | 1): number | null {
  if (laps.length === 0) return null;
  const i = laps.findIndex((l) => l.n === current);
  const next = i < 0 ? 0 : Math.min(laps.length - 1, Math.max(0, i + dir));
  return laps[next]!.n;
}

/** Swipe left = next lap (content moves left), swipe right = previous lap. */
export function swipeDirection(translationX: number): -1 | 1 | 0 {
  if (translationX <= -SWIPE_MIN_PX) return 1;
  if (translationX >= SWIPE_MIN_PX) return -1;
  return 0;
}

export function LapSwipe({
  onStep,
  children,
}: {
  onStep: (dir: -1 | 1) => void;
  children: ReactNode;
}) {
  const pan = usePanGesture({
    activeOffsetX: [-20, 20],
    failOffsetY: [-14, 14],
    runOnJS: true,
    onDeactivate: (e) => {
      const dir = swipeDirection(e.translationX);
      if (dir !== 0) onStep(dir);
    },
  });
  return (
    <GestureHandlerRootView>
      <GestureDetector gesture={pan}>
        <View collapsable={false}>{children}</View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}
