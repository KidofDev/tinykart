import type { XY } from './paths';

/** Splits a line into runs of one colour, by bucket of y over [y0, y1]; runs share their joints. */
export function colorRuns(
  points: readonly XY[],
  y0: number,
  y1: number,
  scale: readonly string[],
): { points: XY[]; color: string }[] {
  const span = y1 - y0 || 1;
  const bucket = (y: number) =>
    Math.max(0, Math.min(scale.length - 1, Math.floor(((y - y0) / span) * scale.length)));
  const runs: { points: XY[]; color: string }[] = [];
  let cur: { points: XY[]; color: string } | null = null;
  let curBucket = -1;
  points.forEach((p, i) => {
    const b = bucket(p.y);
    if (!cur || b !== curBucket) {
      const start: XY[] = i > 0 && cur ? [points[i - 1]!] : [];
      cur = { points: start, color: scale[b]! };
      runs.push(cur);
      curBucket = b;
    }
    cur.points.push(p);
  });
  return runs.filter((r) => r.points.length > 1);
}
