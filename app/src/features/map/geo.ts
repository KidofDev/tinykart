/** Pure geometry for the maps: fit-to-box projection (and its inverse), speed runs, GeoJSON. */
import { distanceM, type Gate, type LatLon } from '@chrono/timing-core';

import { speedBucket } from '../charts/paths';

export interface GeoPoint extends LatLon {
  speed?: number | null;
}

export interface Fit {
  toXY(p: LatLon): [number, number];
  toLatLon(x: number, y: number): LatLon;
}

/** Equirectangular projection fitted (aspect kept) into w×h with `pad` px of margin. */
export function fitProjection(points: readonly LatLon[], w: number, h: number, pad = 12): Fit {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  if (!Number.isFinite(minLat)) {
    minLat = maxLat = 0;
    minLon = maxLon = 0;
  }
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxLon - minLon) * k, 1e-6);
  const spanY = Math.max(maxLat - minLat, 1e-6);
  const s = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY);
  const ox = (w - spanX * s) / 2;
  const oy = (h - spanY * s) / 2;
  return {
    toXY: (p) => [ox + (p.lon - minLon) * k * s, h - oy - (p.lat - minLat) * s],
    toLatLon: (x, y) => ({ lat: minLat + (h - oy - y) / s, lon: minLon + (x - ox) / (k * s) }),
  };
}

export interface SpeedRun {
  color: string;
  points: LatLon[];
}

/** Splits a trace into runs of the same speed colour (consecutive runs share an end point). */
export function speedRuns(points: readonly GeoPoint[], scale: readonly string[]): SpeedRun[] {
  const speeds = points
    .map((p) => p.speed)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const min = speeds.length ? Math.min(...speeds) : 0;
  const max = speeds.length ? Math.max(...speeds) : 0;
  const runs: SpeedRun[] = [];
  for (const p of points) {
    const color =
      p.speed == null ? scale[0]! : scale[speedBucket(p.speed, min, max, scale.length)]!;
    let cur = runs[runs.length - 1];
    if (!cur || cur.color !== color) {
      const last = cur?.points[cur.points.length - 1];
      cur = { color, points: last ? [last] : [] };
      runs.push(cur);
    }
    cur.points.push({ lat: p.lat, lon: p.lon });
  }
  return runs.filter((r) => r.points.length >= 2);
}

export function boundsOf(points: readonly LatLon[]): [number, number, number, number] | null {
  if (points.length === 0) return null;
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const p of points) {
    w = Math.min(w, p.lon);
    e = Math.max(e, p.lon);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  return [w, s, e, n];
}

export interface MapLine {
  points: readonly LatLon[];
  color: string;
  width?: number;
}

export function toFeatureCollection(lines: readonly MapLine[]) {
  return {
    type: 'FeatureCollection' as const,
    features: lines.map((l, i) => ({
      type: 'Feature' as const,
      id: i,
      properties: { color: l.color, width: l.width ?? 4 },
      geometry: {
        type: 'LineString' as const,
        coordinates: l.points.map((p) => [p.lon, p.lat]),
      },
    })),
  };
}

export function gateLine(g: Gate, color: string, width = 3): MapLine {
  return { points: [g.a, g.b], color, width };
}

/** Nearest point index (in projected px) — used to snap taps. */
export function nearestIndex(points: readonly LatLon[], p: LatLon): number {
  let best = -1;
  let bd = Infinity;
  const k = Math.cos((p.lat * Math.PI) / 180);
  points.forEach((q, i) => {
    const d = ((q.lon - p.lon) * k) ** 2 + (q.lat - p.lat) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/** A timing line shorter than this would never be crossed reliably. */
export const MIN_GATE_M = 5;

export function gateLength(a: LatLon, b: LatLon): number {
  return distanceM(a, b);
}

/** Length (px) of a projected polyline, for the draw-in dash of the SVG trace. */
export function polylineLength(xy: readonly (readonly [number, number])[]): number {
  let len = 0;
  for (let i = 1; i < xy.length; i++) {
    const [x0, y0] = xy[i - 1]!;
    const [x1, y1] = xy[i]!;
    len += Math.hypot(x1 - x0, y1 - y0);
  }
  return len;
}

/** Cheap identity of the drawn lines (see charts `dataKey`): same key = same drawing. */
export function linesKey(lines: readonly MapLine[]): string {
  return lines
    .map((l) => {
      const n = l.points.length;
      if (n === 0) return `0:${l.color}`;
      const a = l.points[0]!;
      const z = l.points[n - 1]!;
      return `${n}:${a.lat},${a.lon}:${z.lat},${z.lon}:${l.color}:${l.width ?? ''}`;
    })
    .join('|');
}
