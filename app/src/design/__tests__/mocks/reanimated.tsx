/**
 * Minimal synchronous stand-in for react-native-reanimated in Jest.
 *
 * Reanimated 4.7's own `react-native-reanimated/mock` crashes under jest-expo (native platform):
 * its initialiser calls `setCSSEventHandler`, which JSReanimated throws on. This mock covers the
 * API surface the design system uses; animations resolve instantly so styles can be asserted.
 */
import type { ComponentType } from 'react';
import { Image, ScrollView, Text, View } from 'react-native';

type Shared<T> = { value: T; get: () => T; set: (v: T) => void };

export function useSharedValue<T>(initial: T): Shared<T> {
  // A plain object per call is fine here: tests assert on the rendered output only.
  const box = { value: initial } as Shared<T>;
  box.get = () => box.value;
  box.set = (v: T) => {
    box.value = v;
  };
  return box;
}

export const makeMutable = useSharedValue;

export function useAnimatedStyle<T>(updater: () => T): T {
  return updater();
}

export function useAnimatedProps<T>(updater: () => T): T {
  return updater();
}

export function useDerivedValue<T>(updater: () => T): Shared<T> {
  return useSharedValue(updater());
}

export function useAnimatedReaction() {}

export function useReducedMotion(): boolean {
  return false;
}

export function withTiming<T>(toValue: T, _config?: unknown, callback?: (done: boolean) => void) {
  callback?.(true);
  return toValue;
}

export const withSpring = withTiming;

export function withDelay<T>(_ms: number, animation: T): T {
  return animation;
}

export function withRepeat<T>(animation: T): T {
  return animation;
}

export function withSequence<T>(...animations: T[]): T {
  return animations[animations.length - 1];
}

export function cancelAnimation() {}

export function runOnJS<A extends unknown[], R>(fn: (...args: A) => R) {
  return fn;
}

export function runOnUI<A extends unknown[], R>(fn: (...args: A) => R) {
  return fn;
}

export function interpolate(
  value: number,
  input: readonly number[],
  output: readonly number[],
): number {
  if (value <= input[0]) return output[0];
  for (let i = 1; i < input.length; i++) {
    if (value <= input[i]) {
      const t = (value - input[i - 1]) / (input[i] - input[i - 1]);
      return output[i - 1] + (output[i] - output[i - 1]) * t;
    }
  }
  return output[output.length - 1];
}

/** Returns the output colour of the closest input stop (enough to assert hue direction). */
export function interpolateColor(
  value: number,
  input: readonly number[],
  output: readonly string[],
): string {
  let best = 0;
  for (let i = 1; i < input.length; i++) {
    if (Math.abs(value - input[i]) < Math.abs(value - input[best])) best = i;
  }
  return output[best];
}

export const Extrapolation = { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' } as const;

const identityEasing = (t: number) => t;
export const Easing = {
  linear: identityEasing,
  ease: identityEasing,
  quad: identityEasing,
  cubic: identityEasing,
  in: () => identityEasing,
  out: () => identityEasing,
  inOut: () => identityEasing,
  bezier: () => identityEasing,
};

/** Drops `animatedProps` / `entering` / `exiting` and merges animated props into regular ones. */
export function createAnimatedComponent<P extends object>(Component: ComponentType<P>) {
  function Animated(props: P & { animatedProps?: object; entering?: unknown; exiting?: unknown }) {
    const { animatedProps, entering: _e, exiting: _x, ...rest } = props;
    const merged = { ...(rest as P), ...(animatedProps ?? {}) } as P;
    return <Component {...merged} />;
  }
  return Animated;
}

const AnimatedNS = {
  View: createAnimatedComponent(View),
  Text: createAnimatedComponent(Text),
  Image: createAnimatedComponent(Image),
  ScrollView: createAnimatedComponent(ScrollView),
  createAnimatedComponent,
};

export default AnimatedNS;
