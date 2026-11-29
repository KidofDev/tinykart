/**
 * 60 fps lap clock: the JS side publishes an anchor (lap elapsed at the last fix) on each
 * fix; a Reanimated frame callback extrapolates on the UI thread. The worklet timestamps
 * each new anchor itself (by version), so JS and UI clocks never need to agree.
 */
import { useCallback } from 'react';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

import type { ClockAnchor } from '@/stores/liveSession';

import { extrapolateLapMs } from '../common/clock';

export function useRunningClock(): {
  lapMs: SharedValue<number>;
  publish: (a: ClockAnchor) => void;
} {
  const lapMs = useSharedValue(0);
  const anchorMs = useSharedValue(0);
  const rate = useSharedValue(1);
  const running = useSharedValue(false);
  const version = useSharedValue(0);
  const seenVersion = useSharedValue(-1);
  const seenAt = useSharedValue(0);

  useFrameCallback((frame) => {
    'worklet';
    const now = frame.timestamp;
    if (seenVersion.get() !== version.get()) {
      seenVersion.set(version.get());
      seenAt.set(now);
    }
    lapMs.set(
      running.get()
        ? extrapolateLapMs(anchorMs.get(), seenAt.get(), now, rate.get())
        : anchorMs.get(),
    );
  });

  const publish = useCallback(
    (a: ClockAnchor) => {
      anchorMs.set(a.lapMs);
      rate.set(a.rate);
      running.set(a.running);
      version.set(version.get() + 1);
    },
    [anchorMs, rate, running, version],
  );

  return { lapMs, publish };
}
