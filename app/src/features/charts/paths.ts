/** Pure chart geometry (no Skia import, unit-tested). Produces SVG path strings. */

export interface XY {
  x: number;
  y: number;
}

export interface Domain {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface Box {
  w: number;
  h: number;
  /** inner padding in px */
  pad?: number;
}

export function domainOf(
  series: readonly (readonly XY[])[],
  opts: { yZero?: boolean } = {},
): Domain {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const s of series)
    for (const p of s) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
  if (!Number.isFinite(x0)) return { x0: 0, x1: 1, y0: 0, y1: 1 };
  if (opts.yZero) {
    y0 = Math.min(0, y0);
    y1 = Math.max(0, y1);
  }
  if (x1 === x0) x1 = x0 + 1;
  if (y1 === y0) {
    y0 -= 1;
    y1 += 1;
  }
  const m = (y1 - y0) * 0.05;
  return { x0, x1, y0: y0 - m, y1: y1 + m };
}

export function scaler(d: Domain, b: Box) {
  const pad = b.pad ?? 0;
  const w = Math.max(1, b.w - 2 * pad);
  const h = Math.max(1, b.h - 2 * pad);
  return {
    x: (v: number) => pad + ((v - d.x0) / (d.x1 - d.x0)) * w,
    y: (v: number) => pad + h - ((v - d.y0) / (d.y1 - d.y0)) * h,
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function linePath(points: readonly XY[], d: Domain, b: Box): string {
  const s = scaler(d, b);
  let out = '';
  let pen = false;
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      pen = false;
      continue;
    }
    out += `${pen ? 'L' : 'M'}${r1(s.x(p.x))} ${r1(s.y(p.y))}`;
    pen = true;
  }
  return out;
}

/** Keeps at most `max` points (uniform stride, last point kept) to bound path size. */
export function decimate<T>(points: readonly T[], max = 600): T[] {
  if (points.length <= max) return [...points];
  const step = points.length / max;
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(points[Math.floor(i * step)]!);
  out.push(points[points.length - 1]!);
  return out;
}

/** Circle path centred in the box (for the friction circle rings). */
export function circlePath(cx: number, cy: number, r: number): string {
  return `M${r1(cx - r)} ${r1(cy)}a${r1(r)} ${r1(r)} 0 1 0 ${r1(2 * r)} 0a${r1(r)} ${r1(r)} 0 1 0 ${r1(-2 * r)} 0`;
}

/** "Nice" tick values between a and b (about `count` of them). */
export function ticks(a: number, b: number, count = 4): number[] {
  if (!(b > a)) return [a];
  const raw = (b - a) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step)
    out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** Colour index in a speed scale (0..n-1) for a speed within [min, max]. */
export function speedBucket(v: number, min: number, max: number, n: number): number {
  if (!(max > min)) return Math.floor(n / 2);
  const u = Math.min(1, Math.max(0, (v - min) / (max - min)));
  return Math.min(n - 1, Math.floor(u * n));
}

/**
 * Cheap identity of a data set for animations: same key = same data (no cross-fade), even when
 * the caller rebuilds its arrays on every render. Length, end points and an inner sample.
 */
export function dataKey(series: readonly (readonly XY[])[], extra: readonly string[] = []): string {
  const one = (pts: readonly XY[]) => {
    const n = pts.length;
    if (n === 0) return '0';
    const a = pts[0]!;
    const m = pts[Math.floor(n / 2)]!;
    const z = pts[n - 1]!;
    return `${n}:${a.x},${a.y}:${m.x},${m.y}:${z.x},${z.y}`;
  };
  return [...series.map(one), ...extra].join('|');
}
