/**
 * Line-crossing flash of the Live screen: green when the lap beats the reference, red when it
 * is slower, violet for a new best lap, cyan without a reference (first lap). Drawn behind the
 * figures (LiveDisplay `underlay`), driven entirely on the UI thread: a lap event writes two
 * shared values, no React render, so the running clock is never delayed.
 */
import { useCallback } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { liveFlashColors } from '@/design';

import type { LapTone } from './announcer';

/** Default fade of the lap flash; `flashHoldMs` (simulator deep link, store captures) holds it longer. */
export const FLASH_FADE_MS = 700;
/** Rise of the flash (ms). */
export const FLASH_IN_MS = 80;
/** Peak opacity: strong, but the figures are drawn over it anyway. */
export const FLASH_PEAK = 0.9;

/** Tone index order shared with the worklet (strings cannot index on the UI thread cheaply). */
const TONES: readonly LapTone[] = ['neutral', 'faster', 'slower', 'best'];
const COLORS: readonly string[] = [
  liveFlashColors.neutral,
  liveFlashColors.faster,
  liveFlashColors.slower,
  liveFlashColors.best,
];

export function flashColor(tone: LapTone): string {
  return COLORS[TONES.indexOf(tone)]!;
}

export interface LapFlashState {
  flash: SharedValue<number>;
  tone: SharedValue<number>;
  trigger: (tone: LapTone) => void;
}

/** Shared values of the flash and the trigger to call on a lap event. */
export function useLapFlash(holdMs = 0): LapFlashState {
  const flash = useSharedValue(0);
  const tone = useSharedValue(0);
  const trigger = useCallback(
    (t: LapTone) => {
      tone.set(Math.max(0, TONES.indexOf(t)));
      flash.set(
        withSequence(
          withTiming(FLASH_PEAK, { duration: FLASH_IN_MS }),
          withDelay(holdMs, withTiming(0, { duration: FLASH_FADE_MS })),
        ),
      );
    },
    [flash, tone, holdMs],
  );
  return { flash, tone, trigger };
}

/** The flash layer itself (full size, under the figures, hidden from screen readers). */
export function LapFlash({ flash, tone }: Pick<LapFlashState, 'flash' | 'tone'>) {
  const style = useAnimatedStyle(() => ({
    opacity: flash.get(),
    backgroundColor: COLORS[tone.get()] ?? COLORS[0],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, style]}
      testID="live-flash"
    />
  );
}
