/**
 * Motion durations (ms), dependency-free so `tokens.ts` can share them without importing
 * Reanimated. Fast: state feedback (press, toggle). Standard: elements entering or leaving.
 * Emphasis: one thing the user must notice (best lap, a number rolling, a trace drawing).
 */
export const motionDurations = { fast: 150, standard: 250, emphasis: 400 } as const;

export type MotionDuration = keyof typeof motionDurations;
