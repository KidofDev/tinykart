import type { GpsFix } from '@chrono/timing-core';

import {
  annotateFixes,
  ImportError,
  num,
  wallClock,
  type ParsedTrace,
  type SessionBundle,
} from './model';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * GPX 1.1, one <trkseg> per timed lap (out/in laps get their own segments).
 * Speed and course go into the Garmin TrackPointExtension v2 (read by most tools);
 * horizontal accuracy and u-blox fix type go into our own `chrono:` extension so a re-imported
 * GPX times laps exactly like the original (the engine filters / weights fixes by hAcc).
 */
export const CHRONO_GPX_NS = 'https://github.com/KidofDev/tinykart/gpx/1';

export function toGpx(b: SessionBundle, creator = 'Chrono Karting'): string {
  const name = b.session.name ?? b.track?.name ?? 'Session';
  const t0 = b.fixes[0]?.t ?? 0;
  const ann = annotateFixes(b.fixes, b.session.laps);
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="${esc(creator)}" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v2" xmlns:chrono="${CHRONO_GPX_NS}">`,
    `<metadata><name>${esc(name)}</name><time>${new Date(b.session.startedAt).toISOString()}</time></metadata>`,
    `<trk><name>${esc(name)}</name>`,
  ];
  let current: number | null | undefined = undefined;
  b.fixes.forEach((x, i) => {
    const lap = ann[i]!.lap;
    if (lap !== current) {
      if (current !== undefined) out.push('</trkseg>');
      out.push('<trkseg>');
      current = lap;
    }
    const parts = [`<trkpt lat="${x.lat.toFixed(7)}" lon="${x.lon.toFixed(7)}">`];
    if (x.alt != null) parts.push(`<ele>${x.alt.toFixed(1)}</ele>`);
    parts.push(`<time>${new Date(wallClock(b.session.startedAt, t0, x.t)).toISOString()}</time>`);
    if (x.sats != null) parts.push(`<sat>${x.sats}</sat>`);
    const hasTpx = x.speed != null || x.heading != null;
    const hasChrono = x.hAcc != null || x.fixType != null;
    if (hasTpx || hasChrono) {
      parts.push('<extensions>');
      if (hasTpx) {
        parts.push('<gpxtpx:TrackPointExtension>');
        if (x.speed != null) parts.push(`<gpxtpx:speed>${x.speed.toFixed(3)}</gpxtpx:speed>`);
        if (x.heading != null) parts.push(`<gpxtpx:course>${x.heading.toFixed(1)}</gpxtpx:course>`);
        parts.push('</gpxtpx:TrackPointExtension>');
      }
      if (x.hAcc != null) parts.push(`<chrono:hacc>${x.hAcc.toFixed(2)}</chrono:hacc>`);
      if (x.fixType != null) parts.push(`<chrono:fixtype>${x.fixType}</chrono:fixtype>`);
      parts.push('</extensions>');
    }
    parts.push('</trkpt>');
    out.push(parts.join(''));
  });
  if (current !== undefined) out.push('</trkseg>');
  out.push('</trk>', '</gpx>');
  return out.join('\n') + '\n';
}

const attr = (tag: string, name: string): number | null => {
  const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`).exec(tag);
  return m ? num(m[1]) : null;
};
const inner = (body: string, local: string): string | null => {
  const m = new RegExp(`<(?:[\\w-]+:)?${local}\\b[^>]*>([^<]*)</(?:[\\w-]+:)?${local}>`).exec(body);
  return m ? m[1]!.trim() : null;
};

/** Small regex-based GPX reader (no DOM in React Native): trkpt + rtept. */
export function parseGpx(text: string): ParsedTrace {
  if (!/<gpx[\s>]/.test(text)) throw new ImportError('unknown-format');
  const name = inner(text.split(/<trkseg|<trkpt/)[0] ?? '', 'name');
  const re = /<(trkpt|rtept)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1>)/g;
  const fixes: GpsFix[] = [];
  let startedAt: number | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const tag = m[2] ?? '';
    const body = m[4] ?? '';
    const lat = attr(tag, 'lat');
    const lon = attr(tag, 'lon');
    if (lat == null || lon == null) continue;
    const time = inner(body, 'time');
    const wall = time ? Date.parse(time) : NaN;
    let t: number;
    if (Number.isFinite(wall)) {
      if (startedAt == null) startedAt = wall;
      t = wall - startedAt;
    } else t = fixes.length * 1000;
    fixes.push({
      t,
      lat,
      lon,
      speed: num(inner(body, 'speed')),
      heading: num(inner(body, 'course')),
      hAcc: num(inner(body, 'hacc')),
      alt: num(inner(body, 'ele')),
      sats: num(inner(body, 'sat')),
      fixType: num(inner(body, 'fixtype')),
      source: 'replay',
    });
  }
  if (fixes.length === 0) throw new ImportError('empty');
  return { name, startedAt, fixes };
}
