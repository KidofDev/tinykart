import type { GpsFix, GpsSourceKind } from '@chrono/timing-core';

import {
  annotateFixes,
  ImportError,
  num,
  wallClock,
  type ParsedTrace,
  type SessionBundle,
} from './model';

export const CSV_COLUMNS = [
  't_ms',
  'utc',
  'lat',
  'lon',
  'speed_ms',
  'speed_kmh',
  'heading_deg',
  'hacc_m',
  'alt_m',
  'sats',
  'fix_type',
  'source',
  'lap',
  'sector',
] as const;

const f = (v: number | null | undefined, digits: number): string =>
  v == null || !Number.isFinite(v) ? '' : v.toFixed(digits);

/** One line per fix, `lap`/`sector` columns (1-based, empty outside timed laps). */
export function toCsv(b: SessionBundle): string {
  const ann = annotateFixes(b.fixes, b.session.laps);
  const t0 = b.fixes[0]?.t ?? 0;
  const lines: string[] = [CSV_COLUMNS.join(',')];
  b.fixes.forEach((x, i) => {
    const a = ann[i]!;
    lines.push(
      [
        f(x.t - t0, 0),
        new Date(wallClock(b.session.startedAt, t0, x.t)).toISOString(),
        f(x.lat, 7),
        f(x.lon, 7),
        f(x.speed, 3),
        f(x.speed == null ? null : x.speed * 3.6, 2),
        f(x.heading, 1),
        f(x.hAcc, 2),
        f(x.alt, 1),
        x.sats == null ? '' : String(x.sats),
        x.fixType == null ? '' : String(x.fixType),
        x.source,
        a.lap == null ? '' : String(a.lap),
        a.sector == null ? '' : String(a.sector + 1),
      ].join(','),
    );
  });
  return lines.join('\n') + '\n';
}

const SOURCES: readonly GpsSourceKind[] = ['kartbox', 'phone', 'replay'];

/** Parses our own CSV (and tolerant variants with lat/lon/time columns). */
export function parseCsv(text: string): ParsedTrace {
  const rows = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (rows.length < 2) throw new ImportError('empty');
  const sep = rows[0]!.includes(';') && !rows[0]!.includes(',') ? ';' : ',';
  const head = rows[0]!.split(sep).map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const iLat = col('lat', 'latitude');
  const iLon = col('lon', 'lng', 'long', 'longitude');
  if (iLat < 0 || iLon < 0) throw new ImportError('invalid', 'missing lat/lon columns');
  const iT = col('t_ms', 'time_ms');
  const iUtc = col('utc', 'time', 'timestamp');
  const iSpeed = col('speed_ms', 'speed');
  const iKmh = col('speed_kmh');
  const iHead = col('heading_deg', 'heading', 'course');
  const iAcc = col('hacc_m', 'hacc', 'accuracy');
  const iAlt = col('alt_m', 'alt', 'altitude', 'ele');
  const iSats = col('sats', 'satellites');
  const iFix = col('fix_type');
  const iSrc = col('source');

  let startedAt: number | null = null;
  const fixes: GpsFix[] = [];
  for (let r = 1; r < rows.length; r++) {
    const c = rows[r]!.split(sep);
    const lat = num(c[iLat]);
    const lon = num(c[iLon]);
    if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    let t: number | null = iT >= 0 ? num(c[iT]) : null;
    if (iUtc >= 0) {
      const wall = Date.parse(c[iUtc] ?? '');
      if (Number.isFinite(wall)) {
        if (startedAt == null) startedAt = wall;
        if (t == null) t = wall - startedAt;
      }
    }
    if (t == null) t = fixes.length * 1000;
    const kmh = iKmh >= 0 ? num(c[iKmh]) : null;
    const src = (iSrc >= 0 ? c[iSrc]?.trim() : undefined) as GpsSourceKind | undefined;
    fixes.push({
      t,
      lat,
      lon,
      speed: iSpeed >= 0 ? num(c[iSpeed]) : kmh == null ? null : kmh / 3.6,
      heading: iHead >= 0 ? num(c[iHead]) : null,
      hAcc: iAcc >= 0 ? num(c[iAcc]) : null,
      alt: iAlt >= 0 ? num(c[iAlt]) : null,
      sats: iSats >= 0 ? num(c[iSats]) : null,
      fixType: iFix >= 0 ? num(c[iFix]) : null,
      source: src && SOURCES.includes(src) ? src : 'replay',
    });
  }
  if (fixes.length === 0) throw new ImportError('empty');
  const t0 = fixes[0]!.t;
  if (t0 !== 0) for (const x of fixes) x.t -= t0;
  return { name: null, startedAt, fixes };
}
