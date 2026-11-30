/**
 * Helpers for traces and charts: draw a path in on first display, cross-fade when the data
 * changes (lap switch). Progress values are shared values, so Skia (`end`, `opacity`) and SVG
 * (`strokeDashoffset`) animate on the UI thread.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  runOnJS,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { motionDurations } from './durations';
import { motionCurves } from './tokens';
import { useMotion } from './useMotion';

/** Time to draw a trace or a chart line in (ms). */
export const DRAW_IN_MS = 900;

export interface DrawIn {
  /** 0 … 1 portion of the path drawn (Skia `end`). Starts at 1 under Reduce Motion. */
  end: SharedValue<number>;
  /** 0 … 1 opacity: the Reduce Motion replacement of the drawing (fade). */
  opacity: SharedValue<number>;
}

/**
 * Draws in once, on mount (`enabled` false = shown directly). Under Reduce Motion the path is
 * whole from the start and fades in instead.
 */
export function useDrawIn({
  enabled = true,
  durationMs = DRAW_IN_MS,
  delayMs = 0,
}: { enabled?: boolean; durationMs?: number; delayMs?: number } = {}): DrawIn {
  const { reduced } = useMotion();
  const [mode] = useState(() => (!enabled ? 'none' : reduced ? 'fade' : 'draw'));
  const end = useSharedValue(mode === 'draw' ? 0 : 1);
  const opacity = useSharedValue(mode === 'fade' ? 0 : 1);
  useEffect(() => {
    if (mode === 'draw') {
      end.set(
        withDelay(delayMs, withTiming(1, { duration: durationMs, easing: motionCurves.standard })),
      );
    } else if (mode === 'fade') {
      opacity.set(
        withDelay(
          delayMs,
          withTiming(1, { duration: motionDurations.standard, easing: motionCurves.decelerate }),
        ),
      );
    }
  }, [mode, delayMs, durationMs, end, opacity]);
  return { end, opacity };
}

export interface Layer<T> {
  key: string;
  item: T;
  /** first layer of the component: drawn in rather than faded in */
  first: boolean;
  /** replaced by a newer layer: fading out, then removed */
  leaving: boolean;
}

/**
 * Keeps the previous version of `item` while a new one (different `key`) fades in over it.
 * Render each layer, fade leaving ones out with `useLayerOpacity`, which calls `remove`.
 * The top layer always carries the latest `item`.
 */
export function useCrossfadeLayers<T>(item: T, key: string) {
  const [layers, setLayers] = useState<Layer<T>[]>(() => [
    { key, item, first: true, leaving: false },
  ]);
  const top = layers[layers.length - 1]!;
  let current = layers;
  if (top.key !== key) {
    // adjusting state during render (React docs pattern): the new layer appears in this render
    current = [
      ...layers.filter((l) => l.key !== key).map((l) => (l.leaving ? l : { ...l, leaving: true })),
      { key, item, first: false, leaving: false },
    ];
    setLayers(current);
  }
  const remove = useCallback(
    (k: string) => setLayers((ls) => ls.filter((l) => !(l.key === k && l.leaving))),
    [],
  );
  const out = current.map((l, i) => (i === current.length - 1 ? { ...l, item } : l));
  return { layers: out, remove };
}

/**
 * Opacity of a cross-fade layer: 1 for the first layer (it draws in instead), 0 → 1 for a new
 * one, → 0 then `onExited(key)` once leaving.
 */
export function useLayerOpacity(
  layer: { key: string; first: boolean; leaving: boolean },
  onExited: (key: string) => void,
): SharedValue<number> {
  const opacity = useSharedValue(layer.first ? 1 : 0);
  const { key, leaving } = layer;
  useEffect(() => {
    const config = { duration: motionDurations.standard, easing: motionCurves.standard };
    if (leaving) {
      opacity.set(
        withTiming(0, config, (finished) => {
          'worklet';
          if (finished) runOnJS(onExited)(key);
        }),
      );
    } else {
      opacity.set(withTiming(1, config));
    }
  }, [leaving, key, onExited, opacity]);
  return opacity;
}
