/**
 * Lost-frame counter for the 8-bit wrapping `seq` of the position frame.
 * - first frame (or first after `reset`) → 0 lost
 * - next expected value is `(last + 1) & 0xff`; a gap of N means N frames lost
 * - a repeated value (same seq twice, e.g. a read after a notify) counts as 0
 * Gaps of 255 frames or more cannot be told apart from a wrap: callers reset the
 * tracker on every (re)connection.
 */
export function createSeqTracker(): { push(seq: number): number; lost(): number; reset(): void } {
  let last: number | null = null;
  let total = 0;
  return {
    push(seq: number): number {
      const s = seq & 0xff;
      if (last === null) {
        last = s;
        return 0;
      }
      if (s === last) return 0;
      const gap = (s - last - 1) & 0xff;
      last = s;
      total += gap;
      return gap;
    },
    lost: () => total,
    reset() {
      last = null;
      total = 0;
    },
  };
}
