/**
 * Signal-quality thresholds (documented in ./README.md and .team/DECISIONS.md).
 *
 * | source  | good                    | fair                    | poor            |
 * |---------|-------------------------|-------------------------|-----------------|
 * | kartbox | hAcc ≤ 2 m and ≥ 10 Hz  | hAcc ≤ 5 m and ≥ 5 Hz   | anything else   |
 * | phone   | hAcc ≤ 5 m and ≥ 0.8 Hz | hAcc ≤ 10 m and ≥ 0.5 Hz| anything else   |
 * | replay  | hAcc ≤ 5 m (or unknown) | hAcc ≤ 10 m             | anything else   |
 * `none` when no valid fix was received in the last 2 s (rate 0).
 * Laps are still timed in `poor`, but the UI should warn: GPS error then exceeds the
 * timing engine's interpolation accuracy.
 */
import type { GpsSourceKind } from '@chrono/timing-core';

import type { SignalQuality } from '../contracts';

export const QUALITY_THRESHOLDS: Record<
  GpsSourceKind,
  { good: { hAcc: number; rateHz: number }; fair: { hAcc: number; rateHz: number } }
> = {
  kartbox: { good: { hAcc: 2, rateHz: 10 }, fair: { hAcc: 5, rateHz: 5 } },
  phone: { good: { hAcc: 5, rateHz: 0.8 }, fair: { hAcc: 10, rateHz: 0.5 } },
  replay: { good: { hAcc: 5, rateHz: 0 }, fair: { hAcc: 10, rateHz: 0 } },
};

export function signalQuality(
  kind: GpsSourceKind,
  hAcc: number | null,
  rateHz: number,
): SignalQuality {
  if (rateHz <= 0) return 'none';
  const th = QUALITY_THRESHOLDS[kind];
  const acc = hAcc ?? (kind === 'replay' ? 0 : Number.POSITIVE_INFINITY);
  if (acc <= th.good.hAcc && rateHz >= th.good.rateHz) return 'good';
  if (acc <= th.fair.hAcc && rateHz >= th.fair.rateHz) return 'fair';
  return 'poor';
}
