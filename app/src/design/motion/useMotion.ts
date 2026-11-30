import { useMemo } from 'react';
import { useReducedMotion, type WithTimingConfig } from 'react-native-reanimated';

import { motionDurations, type MotionDuration } from './durations';
import { ENTER_OFFSET, motionCurves, motionSprings, type MotionCurve } from './tokens';

export interface MotionApi {
  /** System Reduce Motion: movement, scale, parallax and waves become fades, or nothing. */
  reduced: boolean;
  durations: typeof motionDurations;
  curves: typeof motionCurves;
  springs: typeof motionSprings;
  /** Timing config from a named duration and curve. */
  timing: (duration?: MotionDuration, curve?: MotionCurve) => WithTimingConfig;
  /** Entry offset in pt: `ENTER_OFFSET`, or 0 under Reduce Motion. */
  enterOffset: number;
}

/** Pure part of `useMotion`, for code that already knows the Reduce Motion setting. */
export function motionApi(reduced: boolean): MotionApi {
  return {
    reduced,
    durations: motionDurations,
    curves: motionCurves,
    springs: motionSprings,
    timing: (duration = 'standard', curve = 'standard') => ({
      duration: motionDurations[duration],
      easing: motionCurves[curve],
    }),
    enterOffset: reduced ? 0 : ENTER_OFFSET,
  };
}

/** Motion tokens + the system Reduce Motion setting. */
export function useMotion(): MotionApi {
  const reduced = useReducedMotion();
  return useMemo(() => motionApi(reduced), [reduced]);
}
