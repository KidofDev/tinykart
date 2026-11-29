import type { GpsFix, Lap, SessionSummary, Track } from '@chrono/timing-core';

import {
  createKartsRepo,
  createSessionsRepo,
  createSettingsRepo,
  createTracksRepo,
} from '@/data/repos';
import { migrate } from '@/data/schema';
import { createMemoryDb } from '@/data/__tests__/nodeDb';

import {
  annotateFixes,
  buildBackup,
  createExporter,
  createImporter,
  detectFormat,
  fileBaseName,
  ImportError,
  parseCsv,
  parseGpx,
  parseJsonFile,
  parseVbo,
  serialize,
  toCsv,
  toGpx,
  toSessionJson,
  toVbo,
  type SessionBundle,
} from '../index';

jest.mock('@chrono/timing-core', () => ({
  detectTrack: jest.fn((_p: unknown, tracks: { id: string }[]) => tracks[0] ?? null),
  createTimingEngine: jest.fn(() => {
    const fixes: unknown[] = [];
    return {
      setTrack: jest.fn(),
      push: (f: unknown) => {
        fixes.push(f);
        return [];
      },
      getLaps: () => [
        {
          n: 1,
          startT: 0,
          endT: 2000,
          timeMs: 2000,
          distanceM: 40,
          sectorMs: [1000, 1000],
          maxSpeed: 20,
          minSpeed: 10,
          valid: true,
          fixRange: [0, 2],
        },
      ],
      getFixes: () => fixes,
    };
  }),
  summarizeSession: jest.fn((s: { laps: { timeMs: number }[] }) => {
    const { laps, ...rest } = s;
    return {
      ...rest,
      lapCount: laps.length,
      bestLapMs: Math.min(...laps.map((l) => l.timeMs)),
      theoreticalBestMs: null,
      consistency: null,
    };
  }),
}));

const START = Date.UTC(2026, 10, 29, 9, 30, 0);

const track: Track = {
  id: 'trk',
  name: 'Piste d’essai',
  start: { a: { lat: 46.0001, lon: 1.9999 }, b: { lat: 46.0001, lon: 2.0001 } },
  direction: 1,
  splits: [{ a: { lat: 46.0005, lon: 1.9999 }, b: { lat: 46.0005, lon: 2.0001 } }],
  source: 'user',
  createdAt: 1,
  updatedAt: 1,
};

const fixes: GpsFix[] = Array.from({ length: 6 }, (_, i) => ({
  t: 1000 + i * 1000,
  lat: 46 + i * 0.0001,
  lon: -1.5 + i * 0.00005,
  speed: 10 + i,
  heading: 12.5,
  hAcc: 1.2,
  alt: 100 + i,
  sats: 14,
  fixType: 3,
  source: 'kartbox',
}));

const laps: Lap[] = [
  {
    n: 1,
    startT: 1500,
    endT: 4500,
    timeMs: 3000,
    distanceM: 30,
    sectorMs: [1600, 1400],
    maxSpeed: 14,
    minSpeed: 11,
    valid: true,
    fixRange: [1, 3],
  },
];

const summary: SessionSummary = {
  id: 's1',
  trackId: 'trk',
  startedAt: START,
  endedAt: START + 6000,
  source: 'kartbox',
  lapCount: 1,
  bestLapMs: 3000,
  theoreticalBestMs: 3000,
  consistency: null,
  setup: { tyrePressureFrontBar: 0.75 },
  name: 'Essais',
};

const bundle: SessionBundle = { session: { ...summary, laps }, track, fixes, imu: [] };

describe('annotateFixes', () => {
  it('assigns lap and sector by fix range and sector times', () => {
    expect(annotateFixes(fixes, laps)).toEqual([
      { lap: null, sector: null },
      { lap: 1, sector: 0 }, // t=2000 <= 1500+1600
      { lap: 1, sector: 0 }, // t=3000
      { lap: 1, sector: 1 }, // t=4000
      { lap: null, sector: null },
      { lap: null, sector: null },
    ]);
  });
  it('leaves sector null after a missed split', () => {
    const l = { ...laps[0]!, sectorMs: [null, 1400] };
    expect(annotateFixes(fixes, [l])[2]).toEqual({ lap: 1, sector: null });
  });
});

describe('CSV', () => {
  it('writes one line per fix with lap/sector and round-trips', () => {
    const csv = toCsv(bundle);
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(7);
    expect(lines[0]).toBe(
      't_ms,utc,lat,lon,speed_ms,speed_kmh,heading_deg,hacc_m,alt_m,sats,fix_type,source,lap,sector',
    );
    expect(lines[2]).toBe(
      '1000,2026-11-29T09:30:01.000Z,46.0001000,-1.4999500,11.000,39.60,12.5,1.20,101.0,14,3,kartbox,1,1',
    );
    const back = parseCsv(csv);
    expect(back.startedAt).toBe(START);
    expect(back.fixes).toHaveLength(6);
    expect(back.fixes[3]).toEqual({ ...fixes[3], t: 3000 });
  });
  it('accepts a minimal foreign CSV and rejects garbage', () => {
    const p = parseCsv('latitude;longitude\n46.1;2.2\n46.2;2.3\n');
    expect(p.fixes.map((f) => [f.t, f.lat, f.lon, f.source])).toEqual([
      [0, 46.1, 2.2, 'replay'],
      [1000, 46.2, 2.3, 'replay'],
    ]);
    expect(() => parseCsv('a,b\n1,2')).toThrow(ImportError);
    expect(() => parseCsv('lat,lon\n')).toThrow(ImportError);
  });
});

describe('GPX', () => {
  it('writes a valid GPX 1.1 with one segment per lap and round-trips', () => {
    const gpx = toGpx(bundle);
    expect(gpx).toContain('<gpx version="1.1"');
    expect(gpx).toContain('xmlns="http://www.topografix.com/GPX/1/1"');
    expect(gpx.match(/<trkseg>/g)).toHaveLength(3); // out, lap 1, in
    expect(gpx.match(/<\/trkseg>/g)).toHaveLength(3);
    expect(gpx).toContain('<gpxtpx:speed>12.000</gpxtpx:speed>');
    expect(gpx).toContain('<name>Essais</name>');
    const back = parseGpx(gpx);
    expect(back.name).toBe('Essais');
    expect(back.startedAt).toBe(START);
    expect(back.fixes).toHaveLength(6);
    expect(back.fixes[5]).toMatchObject({
      t: 5000,
      lat: fixes[5]!.lat,
      lon: fixes[5]!.lon,
      speed: 15,
      heading: 12.5,
      alt: 105,
      sats: 14,
    });
  });
  it('escapes XML and reads self-closing points without time', () => {
    const g = toGpx({ ...bundle, session: { ...bundle.session, name: 'A & <B>' } });
    expect(g).toContain('A &amp; &lt;B&gt;');
    const p = parseGpx(
      '<gpx><trk><trkseg><trkpt lon=\'2.5\' lat=\'45.5\'/><trkpt lat="45.6" lon="2.6"></trkpt></trkseg></trk></gpx>',
    );
    expect(p.fixes.map((f) => [f.t, f.lat, f.lon])).toEqual([
      [0, 45.5, 2.5],
      [1000, 45.6, 2.6],
    ]);
  });
});

describe('VBO', () => {
  it('writes minutes with west-positive longitude, start line, and round-trips', () => {
    const vbo = toVbo(bundle);
    expect(vbo).toContain('[header]');
    expect(vbo).toContain('[laptiming]');
    expect(vbo).toContain('sats time lat long velocity heading height');
    const data = vbo.split('[data]\r\n')[1]!.trim().split('\r\n');
    expect(data).toHaveLength(6);
    // 46° = 2760', -1.5° (east negative) => +90'
    expect(data[0]).toBe('014 093000.00 +02760.00000 +00090.00000 036.000 012.50 +00100.00');
    const back = parseVbo(vbo);
    expect(back.fixes).toHaveLength(6);
    expect(back.fixes[2]!.t).toBe(2000);
    expect(back.fixes[2]!.lat).toBeCloseTo(fixes[2]!.lat, 7);
    expect(back.fixes[2]!.lon).toBeCloseTo(fixes[2]!.lon, 7);
    expect(back.fixes[2]!.speed).toBeCloseTo(12, 3);
  });
});

describe('JSON', () => {
  it('round-trips a session file and validates', () => {
    const p = parseJsonFile(toSessionJson(bundle, 42));
    expect(p.kind).toBe('session');
    if (p.kind === 'session') {
      expect(p.file.exportedAt).toBe(42);
      expect(p.file.session).toEqual(bundle.session);
      expect(p.file.fixes).toEqual(fixes);
    }
    expect(() => parseJsonFile('{"format":"chrono-karting/session","version":9}')).toThrow(
      'unsupported-version',
    );
    expect(() => parseJsonFile('{"format":"chrono-karting/session","version":1}')).toThrow(
      ImportError,
    );
    expect(() => parseJsonFile('nope')).toThrow(ImportError);
  });
});

describe('detectFormat / names', () => {
  it('sniffs content', () => {
    expect(detectFormat(toSessionJson(bundle))).toBe('json');
    expect(detectFormat(toGpx(bundle))).toBe('gpx');
    expect(detectFormat(toVbo(bundle))).toBe('vbo');
    expect(detectFormat(toCsv(bundle))).toBe('csv');
    expect(() => detectFormat('hello')).toThrow(ImportError);
  });
  it('builds a safe file name', () => {
    expect(fileBaseName(bundle)).toMatch(/^chronokart-essais-\d{8}-\d{4}$/);
    for (const f of ['csv', 'gpx', 'vbo', 'json'] as const)
      expect(serialize(bundle, f).length).toBeGreaterThan(50);
  });
});

describe('exporter / importer (in-memory SQLite)', () => {
  async function setup() {
    const db = createMemoryDb();
    await migrate(db);
    const get = async () => db;
    const repos = {
      sessions: createSessionsRepo(get),
      tracks: createTracksRepo(get),
      karts: createKartsRepo(get),
      settings: createSettingsRepo(get),
    };
    const files = new Map<string, string>();
    let n = 0;
    const importer = createImporter({
      ...repos,
      readFile: async (uri) => files.get(uri) ?? '',
      newId: () => `id${++n}`,
      now: () => START,
    });
    const exporter = createExporter({
      ...repos,
      writeFile: async (name, content) => {
        files.set(`file:///cache/${name}`, content);
        return `file:///cache/${name}`;
      },
    });
    return { repos, files, importer, exporter };
  }

  it('exports a stored session and re-imports it as a new session', async () => {
    const { repos, importer, exporter } = await setup();
    await repos.tracks.upsert(track);
    await repos.sessions.create(summary);
    await repos.sessions.appendFixes('s1', fixes);
    await repos.sessions.finish('s1', laps, summary);
    const uri = await exporter.exportSession('s1', 'json');
    expect(uri).toMatch(/\.json$/);
    const id = await importer.importFile(uri);
    expect(id).toBe('id1');
    const copy = await repos.sessions.get('id1');
    expect(copy?.laps).toEqual(laps);
    expect(copy?.name).toBe('Essais');
    expect(await repos.sessions.getFixes('id1')).toHaveLength(6);
  });

  it('imports a GPX, detects the track and times laps', async () => {
    const { repos, importer, files } = await setup();
    await repos.tracks.upsert(track);
    files.set('x.gpx', toGpx(bundle));
    const id = await importer.importFile('x.gpx');
    const s = await repos.sessions.get(id);
    expect(s?.trackId).toBe('trk');
    expect(s?.lapCount).toBe(1);
    expect(s?.bestLapMs).toBe(2000);
    expect(s?.source).toBe('replay');
  });

  it('imports a CSV without any known track (no laps)', async () => {
    const { repos, importer } = await setup();
    const id = await importer.importText(toCsv(bundle));
    const s = await repos.sessions.get(id);
    expect(s?.trackId).toBeNull();
    expect(s?.laps).toEqual([]);
    expect(s?.startedAt).toBe(START);
  });

  it('builds and restores a global backup without duplicating sessions', async () => {
    const a = await setup();
    await a.repos.tracks.upsert(track);
    await a.repos.karts.upsert({ id: 'k', name: 'Kart', createdAt: 1 });
    await a.repos.settings.set('app.settings', { units: 'mph' });
    await a.repos.sessions.create(summary);
    await a.repos.sessions.appendFixes('s1', fixes);
    await a.repos.sessions.finish('s1', laps, summary);
    const backup = await buildBackup(a.repos, 7);
    expect(backup.sessions).toHaveLength(1);

    const b = await setup();
    const res = await b.importer.restoreBackup(backup);
    expect(res).toEqual({ sessions: 1, tracks: 1 });
    expect((await b.repos.sessions.get('s1'))?.laps).toEqual(laps);
    expect(await b.repos.settings.get('app.settings', {})).toEqual({ units: 'mph' });
    expect(await b.repos.karts.list()).toHaveLength(1);
    const again = await b.importer.restoreBackup(backup);
    expect(again.sessions).toBe(0);
  });
});
