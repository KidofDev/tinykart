/**
 * Motion tokens: named curves and springs. Durations live in ./durations (shared with
 * `tokens.durations`). Everything here is plain data, usable inside worklets.
 */
import { Easing } from 'react-native-reanimated';

export { motionDurations, type MotionDuration } from './durations';

/**
 * Named curves (cubic Béziers).
 * - `standard`: moves within the screen (start and end at rest);
 * - `decelerate`: things entering (arrive fast, settle softly);
 * - `accelerate`: things leaving (start softly, leave fast).
 */
export const motionCurves = {
  standard: Easing.bezier(0.2, 0, 0, 1),
  decelerate: Easing.bezier(0, 0, 0, 1),
  accelerate: Easing.bezier(0.3, 0, 1, 1),
} as const;

export type MotionCurve = keyof typeof motionCurves;

/**
 * Named springs (Reanimated physics config).
 * - `gentle`: sheets, toasts — no visible overshoot;
 * - `snappy`: press feedback — fast, critically damped;
 * - `bouncy-sobre`: a single, small overshoot for a celebration (best lap). Never more.
 */
export const motionSprings = {
  gentle: { damping: 22, stiffness: 180, mass: 1 },
  snappy: { damping: 30, stiffness: 500, mass: 0.7 },
  'bouncy-sobre': { damping: 12, stiffness: 260, mass: 0.9 },
} as const;

export type MotionSpring = keyof typeof motionSprings;

/** Cascade: each list item enters `STAGGER_MS` after the previous one… */
export const STAGGER_MS = 40;
/** …up to this many items; later ones share the last delay (the list never feels slow). */
export const STAGGER_MAX_ITEMS = 8;

/** Entry offset (pt) of elements that slide in. Zero under Reduce Motion (fade only). */
export const ENTER_OFFSET = 12;

/** Delay of the item at `index` in a cascade, capped. */
export function staggerDelay(index: number, stepMs = STAGGER_MS): number {
  'worklet';
  const i = Math.max(0, Math.min(Math.floor(index), STAGGER_MAX_ITEMS));
  return i * stepMs;
}
