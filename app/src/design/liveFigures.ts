/**
 * Live rule « under a lap flash every figure is white » (.design/DIRECTION.md §2.7): the best-lap
 * violet (`personalBest`) must not sit on the violet flash, and it drops under 3:1 on the green /
 * cyan ones. The figure colour therefore blends to white as the flash rises and is fully white
 * from `FLASH_WHITE_AT` (a share of the flash peak) on.
 * JS-thread helper: from an animated style, mirror it with `interpolateColor`.
 */
import { mix } from './color';
import { liveColors } from './tokens';

/** Share of the flash peak (0-1) from which figures are fully white. */
export const FLASH_WHITE_AT = 0.3;

/**
 * @param base figure colour at rest (e.g. `liveColors.personalBest`)
 * @param flashShare flash opacity divided by its peak, 0 (no flash) … 1 (peak)
 * @returns `base` when there is no flash, white from `FLASH_WHITE_AT` on, blended in between
 */
export function liveFigureColor(base: string, flashShare: number): string {
  const t = Math.max(0, Math.min(1, flashShare / FLASH_WHITE_AT));
  return t === 0 ? base : mix(base, liveColors.text, t);
}
