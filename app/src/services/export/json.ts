import type { GpsFix, ImuSample, Kart, Track } from '@chrono/timing-core';

import type { StoredSession } from '@/services/contracts';

import { ImportError, type SessionBundle } from './model';

export const SESSION_FORMAT = 'chrono-karting/session';
export const BACKUP_FORMAT = 'chrono-karting/backup';
export const JSON_VERSION = 1;

export interface SessionFileV1 {
  format: typeof SESSION_FORMAT;
  version: 1;
  exportedAt: number;
  session: StoredSession;
  track: Track | null;
  fixes: GpsFix[];
  imu: ImuSample[];
}

export interface BackupFileV1 {
  format: typeof BACKUP_FORMAT;
  version: 1;
  exportedAt: number;
  tracks: Track[];
  karts: Kart[];
  settings: Record<string, unknown>;
  sessions: Omit<SessionFileV1, 'format' | 'version' | 'exportedAt' | 'track'>[];
}

export function toSessionJson(b: SessionBundle, now = Date.now()): string {
  const file: SessionFileV1 = {
    format: SESSION_FORMAT,
    version: JSON_VERSION,
    exportedAt: now,
    session: b.session,
    track: b.track,
    fixes: b.fixes,
    imu: b.imu,
  };
  return JSON.stringify(file);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function checkSession(s: unknown): asserts s is StoredSession {
  if (
    !isObj(s) ||
    typeof s.id !== 'string' ||
    typeof s.startedAt !== 'number' ||
    !Array.isArray(s.laps)
  )
    throw new ImportError('invalid', 'session');
}
function checkFixes(f: unknown): asserts f is GpsFix[] {
  if (!Array.isArray(f)) throw new ImportError('invalid', 'fixes');
  for (const x of f)
    if (
      !isObj(x) ||
      typeof x.t !== 'number' ||
      typeof x.lat !== 'number' ||
      typeof x.lon !== 'number'
    )
      throw new ImportError('invalid', 'fix');
}
function checkTrack(t: unknown): asserts t is Track {
  if (!isObj(t) || typeof t.id !== 'string' || typeof t.name !== 'string' || !isObj(t.start))
    throw new ImportError('invalid', 'track');
}

export function parseJsonFile(
  text: string,
): { kind: 'session'; file: SessionFileV1 } | { kind: 'backup'; file: BackupFileV1 } {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new ImportError('invalid', 'json');
  }
  if (!isObj(v)) throw new ImportError('unknown-format');
  if (v.format === SESSION_FORMAT) {
    if (v.version !== 1) throw new ImportError('unsupported-version');
    checkSession(v.session);
    checkFixes(v.fixes);
    if (v.track != null) checkTrack(v.track);
    return {
      kind: 'session',
      file: {
        ...(v as unknown as SessionFileV1),
        track: (v.track as Track | null) ?? null,
        imu: Array.isArray(v.imu) ? (v.imu as ImuSample[]) : [],
      },
    };
  }
  if (v.format === BACKUP_FORMAT) {
    if (v.version !== 1) throw new ImportError('unsupported-version');
    if (!Array.isArray(v.tracks) || !Array.isArray(v.sessions)) throw new ImportError('invalid');
    v.tracks.forEach(checkTrack);
    for (const s of v.sessions as unknown[]) {
      if (!isObj(s)) throw new ImportError('invalid');
      checkSession(s.session);
      checkFixes(s.fixes);
    }
    return {
      kind: 'backup',
      file: {
        ...(v as unknown as BackupFileV1),
        karts: Array.isArray(v.karts) ? (v.karts as Kart[]) : [],
        settings: isObj(v.settings) ? v.settings : {},
      },
    };
  }
  throw new ImportError('unknown-format');
}
