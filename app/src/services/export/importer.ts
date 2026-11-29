import {
  createTimingEngine,
  detectTrack,
  summarizeSession,
  type GpsFix,
  type ImuSample,
  type Lap,
  type SessionSummary,
} from '@chrono/timing-core';

import type {
  Importer,
  KartsRepo,
  SessionsRepo,
  SettingsRepo,
  StoredSession,
  TracksRepo,
} from '@/services/contracts';

import { parseCsv } from './csv';
import { parseGpx } from './gpx';
import { parseJsonFile, type BackupFileV1, type SessionFileV1 } from './json';
import { ImportError, type ParsedTrace } from './model';
import { parseVbo } from './vbo';

export interface ImporterDeps {
  sessions: SessionsRepo;
  tracks: TracksRepo;
  karts: KartsRepo;
  settings: SettingsRepo;
  readFile: (uri: string) => Promise<string>;
  newId: () => string;
  now?: () => number;
}

export type DetectedFormat = 'json' | 'gpx' | 'vbo' | 'csv';

export function detectFormat(text: string): DetectedFormat {
  const head = text.replace(/^﻿/, '').trimStart().slice(0, 4096);
  if (head.startsWith('{')) return 'json';
  if (/<gpx[\s>]/.test(head)) return 'gpx';
  if (/^\[header\]/m.test(head) || /^File created on/.test(head)) return 'vbo';
  if (/^[^\n]*\b(lat|latitude)\b/i.test(head)) return 'csv';
  throw new ImportError('unknown-format');
}

export interface ExtendedImporter extends Importer {
  importText(text: string): Promise<string>;
  restoreBackup(file: BackupFileV1): Promise<{ sessions: number; tracks: number }>;
}

export function createImporter(deps: ImporterDeps): ExtendedImporter {
  const now = () => deps.now?.() ?? Date.now();

  async function store(
    summary: SessionSummary,
    laps: readonly Lap[],
    fixes: readonly GpsFix[],
    imu: readonly ImuSample[],
  ) {
    await deps.sessions.create({
      ...summary,
      lapCount: 0,
      bestLapMs: null,
      theoreticalBestMs: null,
      consistency: null,
    });
    await deps.sessions.appendFixes(summary.id, fixes);
    if (imu.length) await deps.sessions.appendImu(summary.id, imu);
    await deps.sessions.finish(summary.id, laps, summary);
  }

  /** Foreign trace: auto-detect the track and re-time the laps with the engine. */
  async function storeTrace(p: ParsedTrace): Promise<string> {
    const tracks = await deps.tracks.list();
    const first = p.fixes[0]!;
    const track = tracks.length ? detectTrack(first, tracks) : null;
    let laps: Lap[] = [];
    let fixes: readonly GpsFix[] = p.fixes;
    if (track) {
      const engine = createTimingEngine();
      engine.setTrack(track);
      for (const f of p.fixes) engine.push(f);
      laps = engine.getLaps();
      fixes = engine.getFixes();
    }
    const startedAt = p.startedAt ?? now();
    const base = {
      id: deps.newId(),
      trackId: track?.id ?? null,
      startedAt,
      endedAt: startedAt + (p.fixes[p.fixes.length - 1]!.t - first.t),
      source: 'replay' as const,
      setup: {},
      name: p.name,
    };
    const summary: SessionSummary = laps.length
      ? summarizeSession({ ...base, laps })
      : { ...base, lapCount: 0, bestLapMs: null, theoreticalBestMs: null, consistency: null };
    await store(summary, laps, fixes, []);
    return summary.id;
  }

  async function storeSessionFile(f: SessionFileV1, keepId: boolean): Promise<string> {
    let trackId = f.session.trackId;
    if (f.track) {
      const existing = await deps.tracks.get(f.track.id);
      if (!existing) await deps.tracks.upsert({ ...f.track, source: 'imported' });
      trackId = f.track.id;
    }
    const id = keepId ? f.session.id : deps.newId();
    const { laps, ...rest } = f.session as StoredSession;
    await store({ ...rest, id, trackId }, laps, f.fixes, f.imu ?? []);
    return id;
  }

  async function restoreBackup(file: BackupFileV1) {
    for (const t of file.tracks) await deps.tracks.upsert(t);
    for (const k of file.karts) await deps.karts.upsert(k);
    for (const [key, value] of Object.entries(file.settings)) await deps.settings.set(key, value);
    let n = 0;
    for (const s of file.sessions) {
      if (await deps.sessions.get(s.session.id)) continue;
      await storeSessionFile(
        { format: 'chrono-karting/session', version: 1, exportedAt: 0, track: null, ...s },
        true,
      );
      n++;
    }
    return { sessions: n, tracks: file.tracks.length };
  }

  async function importText(text: string): Promise<string> {
    switch (detectFormat(text)) {
      case 'json': {
        const parsed = parseJsonFile(text);
        if (parsed.kind === 'session') return storeSessionFile(parsed.file, false);
        await restoreBackup(parsed.file);
        return parsed.file.sessions[0]?.session.id ?? '';
      }
      case 'gpx':
        return storeTrace(parseGpx(text));
      case 'vbo':
        return storeTrace(parseVbo(text));
      case 'csv':
        return storeTrace(parseCsv(text));
    }
  }

  return {
    importText,
    restoreBackup,
    async importFile(uri) {
      return importText(await deps.readFile(uri));
    },
  };
}
