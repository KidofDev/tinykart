/**
 * TEMPORARY fallback trace generator, used only while `@chrono/timing-core`'s
 * `simulateSession` is still a stub (it throws "not implemented"). Removed at merge.
 * Drives along `track.outline` (closed loop) with a speed that varies through the lap.
 */
import { simulateSession, type GpsFix, type Track } from '@chrono/timing-core';

const R = 6371008.8;
const rad = Math.PI / 180;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulateLocal(opts: {
  track: Track;
  laps: number;
  hz: number;
  lapTimeMs: number;
  noiseM?: number;
  seed?: number;
  startT?: number;
}): GpsFix[] {
  const outline = opts.track.outline ?? [];
  if (outline.length < 3) return [];
  const lat0 = outline[0]!.lat;
  const lon0 = outline[0]!.lon;
  const k = Math.cos(lat0 * rad);
  const xy = outline.map((p) => [(p.lon - lon0) * rad * R * k, (p.lat - lat0) * rad * R]);
  const cum: number[] = [0];
  for (let i = 0; i < xy.length; i++) {
    const a = xy[i]!;
    const b = xy[(i + 1) % xy.length]!;
    cum.push(cum[i]! + Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!));
  }
  const lapLen = cum[cum.length - 1]!;
  const rnd = mulberry32(opts.seed ?? 1);
  const noise = opts.noiseM ?? 0.5;
  const dt = 1000 / opts.hz;
  const fixes: GpsFix[] = [];
  // Start 30 m before the line so the first crossing happens while moving.
  let s = lapLen - 30;
  let t = opts.startT ?? 0;
  const total = lapLen * opts.laps + 60;
  let travelled = 0;
  const meanSpeed = lapLen / (opts.lapTimeMs / 1000);
  while (travelled < total) {
    const phase = (s % lapLen) / lapLen;
    const lapIdx = Math.floor(travelled / lapLen);
    const speed =
      meanSpeed * (1 + 0.35 * Math.sin(phase * 4 * Math.PI)) * (1 + (lapIdx % 3) * 0.01);
    const d = ((s % lapLen) + lapLen) % lapLen;
    let i = 0;
    while (i < xy.length - 1 && cum[i + 1]! < d) i++;
    const a = xy[i]!;
    const b = xy[(i + 1) % xy.length]!;
    const seg = cum[i + 1]! - cum[i]!;
    const u = seg > 0 ? (d - cum[i]!) / seg : 0;
    const x = a[0]! + (b[0]! - a[0]!) * u + (rnd() - 0.5) * 2 * noise;
    const y = a[1]! + (b[1]! - a[1]!) * u + (rnd() - 0.5) * 2 * noise;
    const heading = (Math.atan2(b[0]! - a[0]!, b[1]! - a[1]!) / rad + 360) % 360;
    fixes.push({
      t: Math.round(t),
      lat: lat0 + y / R / rad,
      lon: lon0 + x / (R * k) / rad,
      speed,
      heading,
      hAcc: 0.8 + rnd() * 0.6,
      sats: 18,
      fixType: 3,
      source: 'replay',
    });
    const step = (speed * dt) / 1000;
    s += step;
    travelled += step;
    t += dt;
  }
  return fixes;
}

/** Uses timing-core when implemented, the local fallback otherwise. */
export function simulateTrace(opts: Parameters<typeof simulateLocal>[0]): GpsFix[] {
  try {
    return simulateSession(opts);
  } catch {
    return simulateLocal(opts);
  }
}
