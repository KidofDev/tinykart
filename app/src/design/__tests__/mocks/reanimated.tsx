/**
 * Synchronous stand-in for react-native-reanimated in Jest (mapped globally by `jest.moduleNameMapper`
 * in app/package.json, and usable per file with
 * `jest.mock('react-native-reanimated', () => jest.requireActual('./mocks/reanimated'))`).
 *
 * Reanimated 4.7's own `react-native-reanimated/mock` crashes under jest-expo (native platform):
 * its initialiser calls `setCSSEventHandler`, which JSReanimated throws on. This mock covers the
 * API surface used by app/src (design system and feature screens, Live included):
 * - animations resolve instantly (`withTiming(x)` → x, `withSequence(a, b)` → b) so styles can be
 *   asserted, and completion callbacks fire synchronously with `finished = true`;
 * - shared values are stable across renders (one object per hook call site);
 * - `useFrameCallback` callbacks run once after each commit and on demand through
 *   `advanceFrames(ms)` (import it from this file) to simulate the UI-thread clock;
 * - `useReducedMotion()` returns what `setReducedMotion(v)` (import it from this file) set,
 *   false by default.
 */
/* eslint-disable react-hooks/refs, react-hooks/immutability -- synchronous mock: shared values are
   plain mutable boxes written during render, like the UI-thread values they stand for. */
import {
  forwardRef,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ComponentType,
  type DependencyList,
  type ReactNode,
} from 'react';
import { FlatList, Image, ScrollView, Text, View } from 'react-native';

type Shared<T> = {
  value: T;
  get: () => T;
  set: (v: T | ((prev: T) => T)) => void;
  modify: (fn: (v: T) => T) => void;
  addListener: (id: number, fn: (v: T) => void) => void;
  removeListener: (id: number) => void;
};

/** Non-hook shared value (Reanimated's `makeMutable`). Writes notify subscribers. */
export function makeMutable<T>(initial: T): Shared<T> {
  let current = initial;
  const listeners = new Map<number, (v: T) => void>();
  const write = (v: T) => {
    if (Object.is(v, current)) return;
    current = v;
    for (const fn of listeners.values()) fn(v);
  };
  const box = {
    get value() {
      return current;
    },
    set value(v: T) {
      write(v);
    },
    get: () => current,
    set: (v: T | ((prev: T) => T)) =>
      write(typeof v === 'function' ? (v as (p: T) => T)(current) : v),
    modify: (fn: (v: T) => T) => write(fn(current)),
    addListener: (id: number, fn: (v: T) => void) => {
      listeners.set(id, fn);
    },
    removeListener: (id: number) => {
      listeners.delete(id);
    },
  };
  return box;
}

let listenerIds = 1;

/**
 * Stable per call site. A write from an effect, event or frame callback re-renders the owning
 * component, so `useAnimatedStyle` / `useAnimatedProps` see the new value (the real library
 * updates the UI thread without a render).
 */
export function useSharedValue<T>(initial: T): Shared<T> {
  const [box] = useState(() => makeMutable(initial));
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const rendering = useRef(true);
  rendering.current = true;
  useEffect(() => {
    rendering.current = false;
  });
  useEffect(() => {
    const id = listenerIds++;
    box.addListener(id, () => {
      if (!rendering.current) bump();
    });
    return () => box.removeListener(id);
  }, [box]);
  return box;
}

export function isSharedValue(v: unknown): boolean {
  return typeof v === 'object' && v !== null && 'value' in v && 'get' in v && 'set' in v;
}

export function useAnimatedStyle<T>(updater: () => T, _deps?: DependencyList): T {
  return updater();
}

export function useAnimatedProps<T>(updater: () => T, _deps?: DependencyList): T {
  return updater();
}

/** Recomputed on every render (the real one recomputes when its inputs change). */
export function useDerivedValue<T>(updater: () => T, _deps?: DependencyList): Shared<T> {
  const sv = useSharedValue<T>(undefined as T);
  sv.value = updater();
  return sv;
}

/** Calls `react(current, previous)` after commit whenever `prepare()` changes. */
export function useAnimatedReaction<T>(
  prepare: () => T,
  react: (current: T, previous: T | null) => void,
  _deps?: DependencyList,
): void {
  const prev = useRef<{ v: T | null; init: boolean }>({ v: null, init: false });
  useEffect(() => {
    const cur = prepare();
    if (!prev.current.init || !Object.is(cur, prev.current.v)) {
      react(cur, prev.current.init ? prev.current.v : null);
      prev.current = { v: cur, init: true };
    }
  });
}

// --- frame callbacks ------------------------------------------------------------------------

export interface FrameInfo {
  timestamp: number;
  timeSincePreviousFrame: number | null;
  timeSinceFirstFrame: number;
}

type FrameEntry = {
  cb: (f: FrameInfo) => void;
  active: boolean;
  first: number | null;
  last: number | null;
};
const frameCallbacks = new Set<FrameEntry>();
let mockNow = 0;

function runFrame(entry: FrameEntry, now: number) {
  if (!entry.active) return;
  if (entry.first === null) entry.first = now;
  entry.cb({
    timestamp: now,
    timeSincePreviousFrame: entry.last === null ? null : now - entry.last,
    timeSinceFirstFrame: now - entry.first,
  });
  entry.last = now;
}

/** Test helper: advances the mock UI clock by `ms` in 16 ms frames and runs frame callbacks. */
export function advanceFrames(ms: number, frameMs = 16): void {
  const end = mockNow + ms;
  while (mockNow < end) {
    mockNow = Math.min(end, mockNow + frameMs);
    for (const e of frameCallbacks) runFrame(e, mockNow);
  }
}

/** Test helper: resets the mock UI clock (call in `beforeEach` if a test depends on it). */
export function resetFrameClock(): void {
  mockNow = 0;
}

export function useFrameCallback(callback: (frame: FrameInfo) => void, autostart = true) {
  const entry = useRef<FrameEntry | null>(null);
  if (entry.current === null)
    entry.current = { cb: callback, active: autostart, first: null, last: null };
  entry.current.cb = callback;
  useEffect(() => {
    const e = entry.current!;
    frameCallbacks.add(e);
    return () => {
      frameCallbacks.delete(e);
    };
  }, []);
  useEffect(() => {
    runFrame(entry.current!, mockNow);
  });
  return {
    callbackId: 0,
    get isActive() {
      return entry.current!.active;
    },
    setActive: (active: boolean) => {
      entry.current!.active = active;
    },
  };
}

// --- environment ----------------------------------------------------------------------------

let reducedMotion = false;

/**
 * Test helper: simulates the system Reduce Motion setting read by `useReducedMotion` (set it
 * before rendering, reset it in `afterEach`).
 */
export function setReducedMotion(value: boolean): void {
  reducedMotion = value;
}

export function useReducedMotion(): boolean {
  return reducedMotion;
}

export const ReduceMotion = { System: 'system', Always: 'always', Never: 'never' } as const;

export function useAnimatedRef<T>() {
  const ref = useRef<T | null>(null);
  return ref;
}

export function useScrollViewOffset(): Shared<number> {
  return useSharedValue(0);
}
export const useScrollOffset = useScrollViewOffset;

export function useAnimatedScrollHandler(handler: unknown) {
  return handler;
}

export function useEvent(handler: unknown) {
  return handler;
}

export function useHandler() {
  return { context: {}, doDependenciesDiffer: false, useWeb: false };
}

export function useAnimatedKeyboard() {
  return { height: useSharedValue(0), state: useSharedValue(0) };
}

export function useAnimatedSensor() {
  return { sensor: useSharedValue({}), unregister: () => {} };
}

export function measure() {
  return null;
}

export function scrollTo() {}

export function setNativeProps() {}

// --- animations (instant) -------------------------------------------------------------------

type Done = (finished?: boolean, current?: unknown) => void;

export function withTiming<T>(toValue: T, _config?: unknown, callback?: Done): T {
  callback?.(true, toValue);
  return toValue;
}

export function withSpring<T>(toValue: T, _config?: unknown, callback?: Done): T {
  callback?.(true, toValue);
  return toValue;
}

export function withDecay(_config?: unknown, callback?: Done): number {
  callback?.(true, 0);
  return 0;
}

export function withDelay<T>(_ms: number, animation: T, _reduceMotion?: unknown): T {
  return animation;
}

export function withRepeat<T>(
  animation: T,
  reps = 2,
  _reverse?: boolean,
  callback?: Done,
  _reduceMotion?: unknown,
): T {
  // infinite repeats (reps <= 0) never finish, as in Reanimated
  if (reps > 0) callback?.(true, animation);
  return animation;
}

let sequenceLog: unknown[][] = [];

/**
 * Test helper: the steps of every `withSequence` started since the last call (each step as its
 * resolved target), then clears the log. Lets a test see a pulse or a flash that the instant
 * mock has already brought back to rest.
 */
export function takeSequenceLog(): unknown[][] {
  const out = sequenceLog;
  sequenceLog = [];
  return out;
}

export function withSequence<T>(...animations: T[]): T {
  const first = animations[0];
  // optional leading ReduceMotion argument, as in Reanimated
  const list =
    typeof first === 'string' && Object.values(ReduceMotion).includes(first as never)
      ? animations.slice(1)
      : animations;
  sequenceLog.push(list);
  return list[list.length - 1];
}

export function withClamp<T>(_config: unknown, animation: T): T {
  return animation;
}

export function cancelAnimation(_sv?: unknown) {}

export function runOnJS<A extends unknown[], R>(fn: (...args: A) => R) {
  return fn;
}

export function runOnUI<A extends unknown[], R>(fn: (...args: A) => R) {
  return fn;
}

export function runOnRuntime<A extends unknown[], R>(_rt: unknown, fn: (...args: A) => R) {
  return fn;
}

// --- interpolation --------------------------------------------------------------------------

export const Extrapolation = { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' } as const;
export const Extrapolate = Extrapolation;

type ExtrapolationArg =
  string | { extrapolateLeft?: string; extrapolateRight?: string } | undefined;

export function interpolate(
  value: number,
  input: readonly number[],
  output: readonly number[],
  extrapolation?: ExtrapolationArg,
): number {
  const left = typeof extrapolation === 'object' ? extrapolation.extrapolateLeft : extrapolation;
  const right = typeof extrapolation === 'object' ? extrapolation.extrapolateRight : extrapolation;
  const seg = (i: number) => {
    const span = input[i] - input[i - 1];
    const t = span === 0 ? 0 : (value - input[i - 1]) / span;
    return output[i - 1] + (output[i] - output[i - 1]) * t;
  };
  if (value < input[0]) {
    if (left === 'clamp') return output[0];
    if (left === 'identity') return value;
    return seg(1);
  }
  for (let i = 1; i < input.length; i++) if (value <= input[i]) return seg(i);
  if (right === 'clamp') return output[output.length - 1];
  if (right === 'identity') return value;
  return seg(input.length - 1);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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

// --- Easing (same functions as Reanimated / React Native) ------------------------------------

type EasingFn = (t: number) => number;

function bezierFn(x1: number, y1: number, x2: number, y2: number): EasingFn {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-6) break;
      const d = slopeX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 30 && Math.abs(sampleX(t) - x) > 1e-6; i++) {
      if (sampleX(t) < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sampleY(t);
  };
}

const easeFn = bezierFn(0.42, 0, 1, 1);

export const Easing = {
  linear: (t: number) => t,
  ease: (t: number) => easeFn(t),
  quad: (t: number) => t * t,
  cubic: (t: number) => t * t * t,
  poly:
    (n: number): EasingFn =>
    (t) =>
      Math.pow(t, n),
  sin: (t: number) => 1 - Math.cos((t * Math.PI) / 2),
  circle: (t: number) => 1 - Math.sqrt(1 - t * t),
  exp: (t: number) => Math.pow(2, 10 * (t - 1)),
  elastic: (bounciness = 1): EasingFn => {
    const p = bounciness * Math.PI;
    return (t) => 1 - Math.pow(Math.cos((t * Math.PI) / 2), 3) * Math.cos(t * p);
  },
  back:
    (s = 1.70158): EasingFn =>
    (t) =>
      t * t * ((s + 1) * t - s),
  bounce: (t: number) => {
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) {
      const u = t - 1.5 / 2.75;
      return 7.5625 * u * u + 0.75;
    }
    if (t < 2.5 / 2.75) {
      const u = t - 2.25 / 2.75;
      return 7.5625 * u * u + 0.9375;
    }
    const u = t - 2.625 / 2.75;
    return 7.5625 * u * u + 0.984375;
  },
  bezier: (x1: number, y1: number, x2: number, y2: number) => ({
    factory: () => bezierFn(x1, y1, x2, y2),
  }),
  bezierFn,
  steps:
    (n = 10, roundToNextStep = true): EasingFn =>
    (t) => {
      const v = Math.min(Math.max(t, 0), 1) * n;
      return (roundToNextStep ? Math.ceil(v) : Math.floor(v)) / n;
    },
  in: (easing: EasingFn): EasingFn => easing,
  out:
    (easing: EasingFn): EasingFn =>
    (t) =>
      1 - easing(1 - t),
  inOut:
    (easing: EasingFn): EasingFn =>
    (t) =>
      t < 0.5 ? easing(t * 2) / 2 : 1 - easing((1 - t) * 2) / 2,
};

// --- layout animations (no-op, chainable builders) ------------------------------------------

type Builder = { [k: string]: (...args: unknown[]) => Builder } & { build: () => () => object };

function builder(): Builder {
  const b: Builder = new Proxy({} as Builder, {
    get: (_t, prop) => {
      if (prop === 'build') return () => () => ({});
      return () => b;
    },
  });
  return b;
}

const builderNames = [
  'FadeIn',
  'FadeOut',
  'FadeInUp',
  'FadeInDown',
  'FadeInLeft',
  'FadeInRight',
  'FadeOutUp',
  'FadeOutDown',
  'FadeOutLeft',
  'FadeOutRight',
  'SlideInUp',
  'SlideInDown',
  'SlideInLeft',
  'SlideInRight',
  'SlideOutUp',
  'SlideOutDown',
  'SlideOutLeft',
  'SlideOutRight',
  'ZoomIn',
  'ZoomOut',
  'LinearTransition',
  'Layout',
  'FadingTransition',
  'SequencedTransition',
  'JumpingTransition',
  'CurvedTransition',
  'EntryExitTransition',
] as const;

const builders = Object.fromEntries(builderNames.map((n) => [n, builder()])) as Record<
  (typeof builderNames)[number],
  Builder
>;
export const {
  FadeIn,
  FadeOut,
  FadeInUp,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  FadeOutUp,
  FadeOutDown,
  FadeOutLeft,
  FadeOutRight,
  SlideInUp,
  SlideInDown,
  SlideInLeft,
  SlideInRight,
  SlideOutUp,
  SlideOutDown,
  SlideOutLeft,
  SlideOutRight,
  ZoomIn,
  ZoomOut,
  LinearTransition,
  Layout,
  FadingTransition,
  SequencedTransition,
  JumpingTransition,
  CurvedTransition,
  EntryExitTransition,
} = builders;

export class Keyframe {
  constructor(readonly definition?: unknown) {}
  duration() {
    return this;
  }
  delay() {
    return this;
  }
  withCallback() {
    return this;
  }
  reduceMotion() {
    return this;
  }
}

// --- components -----------------------------------------------------------------------------

type AnimatedExtra = {
  animatedProps?: object;
  entering?: unknown;
  exiting?: unknown;
  layout?: unknown;
  sharedTransitionTag?: string;
  children?: ReactNode;
};

/** Drops layout-animation props and merges `animatedProps` into regular props. Forwards refs. */
export function createAnimatedComponent<P extends object>(Component: ComponentType<P>) {
  const Animated = forwardRef<unknown, P & AnimatedExtra>(function Animated(props, ref) {
    const {
      animatedProps,
      entering: _e,
      exiting: _x,
      layout: _l,
      sharedTransitionTag: _s,
      ...rest
    } = props;
    const merged = { ...(rest as P), ...(animatedProps ?? {}) } as P;
    const C = Component as ComponentType<P & { ref?: unknown }>;
    return <C {...merged} ref={ref} />;
  });
  return Animated;
}

const AnimatedNS = {
  View: createAnimatedComponent(View),
  Text: createAnimatedComponent(Text),
  Image: createAnimatedComponent(Image),
  ScrollView: createAnimatedComponent(ScrollView),
  FlatList: createAnimatedComponent(FlatList),
  createAnimatedComponent,
};

export const AnimatedView = AnimatedNS.View;
export const AnimatedText = AnimatedNS.Text;

export default AnimatedNS;
