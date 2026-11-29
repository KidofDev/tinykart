import type {
  ExportFormat,
  Exporter,
  KartsRepo,
  SessionsRepo,
  SettingsRepo,
  TracksRepo,
} from '@/services/contracts';

import { toCsv } from './csv';
import { toGpx } from './gpx';
import { BACKUP_FORMAT, toSessionJson, type BackupFileV1 } from './json';
import { fileBaseName, type SessionBundle } from './model';
import { toVbo } from './vbo';

export type WriteFile = (name: string, content: string) => Promise<string>;

export const EXTENSIONS: Record<ExportFormat, string> = {
  csv: 'csv',
  gpx: 'gpx',
  vbo: 'vbo',
  json: 'json',
};

export const MIME_TYPES: Record<ExportFormat, string> = {
  csv: 'text/csv',
  gpx: 'application/gpx+xml',
  vbo: 'text/plain',
  json: 'application/json',
};

export function serialize(b: SessionBundle, format: ExportFormat, now = Date.now()): string {
  switch (format) {
    case 'csv':
      return toCsv(b);
    case 'gpx':
      return toGpx(b);
    case 'vbo':
      return toVbo(b);
    case 'json':
      return toSessionJson(b, now);
  }
}

export async function loadBundle(
  deps: { sessions: SessionsRepo; tracks: TracksRepo },
  sessionId: string,
): Promise<SessionBundle> {
  const session = await deps.sessions.get(sessionId);
  if (!session) throw new Error(`session ${sessionId} not found`);
  const [track, fixes, imu] = await Promise.all([
    session.trackId ? deps.tracks.get(session.trackId) : Promise.resolve(null),
    deps.sessions.getFixes(sessionId),
    deps.sessions.getImu(sessionId),
  ]);
  return { session, track, fixes, imu };
}

export function createExporter(deps: {
  sessions: SessionsRepo;
  tracks: TracksRepo;
  writeFile: WriteFile;
  now?: () => number;
}): Exporter {
  return {
    async exportSession(sessionId, format) {
      const b = await loadBundle(deps, sessionId);
      const content = serialize(b, format, deps.now?.() ?? Date.now());
      return deps.writeFile(`${fileBaseName(b)}.${EXTENSIONS[format]}`, content);
    },
  };
}

/** Settings keys included in a global backup. */
export const BACKUP_SETTINGS_KEYS = ['app.settings'] as const;

export async function buildBackup(
  deps: { sessions: SessionsRepo; tracks: TracksRepo; karts: KartsRepo; settings: SettingsRepo },
  now = Date.now(),
): Promise<BackupFileV1> {
  const [tracks, karts, list] = await Promise.all([
    deps.tracks.list(),
    deps.karts.list(),
    deps.sessions.list(),
  ]);
  const settings: Record<string, unknown> = {};
  for (const k of BACKUP_SETTINGS_KEYS) {
    const v = await deps.settings.get<unknown>(k, null);
    if (v != null) settings[k] = v;
  }
  const sessions: BackupFileV1['sessions'] = [];
  for (const s of list) {
    const full = await deps.sessions.get(s.id);
    if (!full) continue;
    sessions.push({
      session: full,
      fixes: await deps.sessions.getFixes(s.id),
      imu: await deps.sessions.getImu(s.id),
    });
  }
  return { format: BACKUP_FORMAT, version: 1, exportedAt: now, tracks, karts, settings, sessions };
}

export async function exportBackup(
  deps: Parameters<typeof buildBackup>[0] & { writeFile: WriteFile },
  now = Date.now(),
): Promise<string> {
  const backup = await buildBackup(deps, now);
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  return deps.writeFile(
    `chronokart-backup-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`,
    JSON.stringify(backup),
  );
}
