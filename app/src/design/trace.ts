/**
 * Projection of a GPS trace into an SVG box (pure, no React). Equirectangular projection around
 * the trace centre: exact enough for a kart track (< 2 km), keeps the aspect ratio.
 */
export interface TraceInputPoint {
  lat: number;
  lon: number;
  /** m/s, optional: colours the trace with the speed scale. */
  speed?: number | null;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  speed: number | null;
}

export function projectTrace(
  points: readonly TraceInputPoint[],
  width: number,
  height: number,
  padding = 4,
): ProjectedPoint[] {
  if (points.length === 0) return [];
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxLon - minLon) * k, 1e-9);
  const spanY = Math.max(maxLat - minLat, 1e-9);
  const w = Math.max(1, width - 2 * padding);
  const h = Math.max(1, height - 2 * padding);
  const scale = Math.min(w / spanX, h / spanY);
  const offX = padding + (w - spanX * scale) / 2;
  const offY = padding + (h - spanY * scale) / 2;
  return points.map((p) => ({
    x: offX + (p.lon - minLon) * k * scale,
    // north up
    y: offY + (maxLat - p.lat) * scale,
    speed: p.speed ?? null,
  }));
}

/** Drops points closer than `minDist` px to the previous kept one (keeps the last point). */
export function simplify(points: readonly ProjectedPoint[], minDist = 1.5): ProjectedPoint[] {
  const first = points[0];
  if (!first) return [];
  const out: ProjectedPoint[] = [first];
  let last = first;
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (!p) continue;
    if (Math.hypot(p.x - last.x, p.y - last.y) >= minDist || i === points.length - 1) {
      out.push(p);
      last = p;
    }
  }
  return out;
}

export function toPathD(points: readonly ProjectedPoint[], closed = false): string {
  if (points.length === 0) return '';
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
  return d.join('') + (closed ? 'Z' : '');
}

/**
 * Splits the trace into runs of the same speed bucket (one SVG path per run, coloured with
 * `scale[bucket]`). Bounds default to the trace min / max speed.
 */
export function speedRuns(
  points: readonly ProjectedPoint[],
  buckets: number,
  bounds?: { min: number; max: number },
): { bucket: number; d: string }[] {
  const speeds = points.map((p) => p.speed).filter((s): s is number => s != null);
  if (speeds.length < 2 || buckets < 1) return [];
  const min = bounds?.min ?? Math.min(...speeds);
  const max = bounds?.max ?? Math.max(...speeds);
  const span = Math.max(max - min, 1e-6);
  const bucketOf = (s: number | null) =>
    s == null ? 0 : Math.min(buckets - 1, Math.max(0, Math.floor(((s - min) / span) * buckets)));
  const runs: { bucket: number; pts: ProjectedPoint[] }[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p) continue;
    const b = bucketOf(p.speed);
    const cur = runs[runs.length - 1];
    if (cur && cur.bucket === b) {
      cur.pts.push(p);
    } else {
      const prev = cur?.pts[cur.pts.length - 1];
      runs.push({ bucket: b, pts: prev ? [prev, p] : [p] });
    }
  }
  return runs.filter((r) => r.pts.length > 1).map((r) => ({ bucket: r.bucket, d: toPathD(r.pts) }));
}
