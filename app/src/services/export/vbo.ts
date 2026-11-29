import type { GpsFix } from '@chrono/timing-core';

import { ImportError, num, wallClock, type ParsedTrace, type SessionBundle } from './model';

/**
 * Racelogic VBO text format (read by Circuit Tools and most analysis tools).
 * Conventions: latitude and longitude in MINUTES (deg × 60), longitude positive WEST,
 * time = UTC hhmmss.ss, velocity km/h. A `[laptiming]` section carries the start line.
 */
const pad = (n: number, w: number) => String(Math.floor(n)).padStart(w, '0');
const signed = (v: number, intW: number, dec: number) =>
  `${v < 0 ? '-' : '+'}${Math.abs(v)
    .toFixed(dec)
    .padStart(intW + dec + 1, '0')}`;

const vboTime = (ms: number) => {
  const d = new Date(ms);
  const s = d.getUTCSeconds() + d.getUTCMilliseconds() / 1000;
  return `${pad(d.getUTCHours(), 2)}${pad(d.getUTCMinutes(), 2)}${s.toFixed(2).padStart(5, '0')}`;
};

export const toVboLat = (lat: number) => lat * 60;
export const toVboLon = (lon: number) => -lon * 60;

export function toVbo(b: SessionBundle): string {
  const start = new Date(b.session.startedAt);
  const p2 = (n: number) => String(n).padStart(2, '0');
  const t0 = b.fixes[0]?.t ?? 0;
  const out: string[] = [
    `File created on ${p2(start.getDate())}/${p2(start.getMonth() + 1)}/${start.getFullYear()} at ${p2(start.getHours())}:${p2(start.getMinutes())}:${p2(start.getSeconds())}`,
    '',
    '[header]',
    'satellites',
    'time',
    'latitude',
    'longitude',
    'velocity kmh',
    'heading',
    'height',
    '',
    '[comments]',
    'Chrono Karting',
    '',
  ];
  if (b.track) {
    const { a, b: bb } = b.track.start;
    out.push(
      '[laptiming]',
      `Start ${signed(toVboLon(a.lon), 5, 5)} ${signed(toVboLat(a.lat), 5, 5)} ${signed(toVboLon(bb.lon), 5, 5)} ${signed(toVboLat(bb.lat), 5, 5)} ¬ Start / Finish`,
      '',
    );
  }
  out.push('[column names]', 'sats time lat long velocity heading height', '', '[data]');
  for (const x of b.fixes) {
    out.push(
      [
        pad(x.sats ?? 0, 3),
        vboTime(wallClock(b.session.startedAt, t0, x.t)),
        signed(toVboLat(x.lat), 5, 5),
        signed(toVboLon(x.lon), 5, 5),
        ((x.speed ?? 0) * 3.6).toFixed(3).padStart(7, '0'),
        (x.heading ?? 0).toFixed(2).padStart(6, '0'),
        signed(x.alt ?? 0, 5, 2),
      ].join(' '),
    );
  }
  return out.join('\r\n') + '\r\n';
}

const hhmmss = (s: string): number | null => {
  const v = num(s);
  if (v == null) return null;
  const h = Math.floor(v / 10000);
  const m = Math.floor((v % 10000) / 100);
  const sec = v % 100;
  return ((h * 60 + m) * 60 + sec) * 1000;
};

export function parseVbo(text: string): ParsedTrace {
  if (!text.includes('[data]')) throw new ImportError('unknown-format');
  const lines = text.split(/\r?\n/);
  let section = '';
  let cols: string[] = [];
  const fixes: GpsFix[] = [];
  let firstTod: number | null = null;
  let lastTod = 0;
  let dayOffset = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const sec = /^\[(.+)\]$/.exec(line);
    if (sec) {
      section = sec[1]!.toLowerCase();
      continue;
    }
    if (section === 'column names') cols = line.split(/\s+/).map((c) => c.toLowerCase());
    else if (section === 'data') {
      const c = line.split(/\s+/);
      const get = (n: string) => {
        const i = cols.indexOf(n);
        return i >= 0 ? c[i] : undefined;
      };
      const latMin = num(get('lat'));
      const lonMin = num(get('long'));
      if (latMin == null || lonMin == null) continue;
      let tod = hhmmss(get('time') ?? '');
      if (tod == null) tod = fixes.length * 100;
      if (tod + dayOffset < lastTod - 12 * 3600e3) dayOffset += 24 * 3600e3; // midnight rollover
      tod += dayOffset;
      lastTod = tod;
      if (firstTod == null) firstTod = tod;
      const kmh = num(get('velocity'));
      fixes.push({
        t: tod - firstTod,
        lat: latMin / 60,
        lon: -lonMin / 60,
        speed: kmh == null ? null : kmh / 3.6,
        heading: num(get('heading')),
        hAcc: null,
        alt: num(get('height')),
        sats: num(get('sats')),
        source: 'replay',
      });
    }
  }
  if (fixes.length === 0) throw new ImportError('empty');
  return { name: null, startedAt: null, fixes };
}
