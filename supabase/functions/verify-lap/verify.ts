// Recalcul des tours depuis la trace : pur (aucune E/S), testable sans réseau.
// Utilise la copie générée de `packages/timing-core` (_shared/vendor, voir sync-vendor.mjs).
import {
  createTimingEngine,
  type GpsFix,
  type Lap,
  type Track,
} from '../_shared/vendor/timing-core/index.ts';

/** Écart maximal accepté entre le temps du client et le temps recalculé. */
export const TOLERANCE_MS = 5;
/** Version de l'algorithme de calcul, inscrite dans chaque vérification. */
export const ALGO_VERSION = 'timing-core@1.0.0';
/** Vitesse au-delà de laquelle un tour est jugé impossible pour un kart (216 km/h). */
export const MAX_LAP_SPEED_MS = 60;
/** Précision horizontale médiane au-delà de laquelle un tour est écarté. */
export const MAX_MEDIAN_HACC_M = 15;
/** Trou de réception GPS toléré à l'intérieur d'un tour. */
export const MAX_GAP_MS = 2000;

export type Reason =
  | 'mismatch'
  | 'lap_count'
  | 'gap'
  | 'speed'
  | 'accuracy'
  | 'replay_source'
  | 'no_trace'
  | 'track_not_public'
  | 'invalid_lap';

export interface ClientLap {
  n: number;
  timeMs: number;
}

export interface LapVerdict {
  lapN: number;
  status: 'verified' | 'rejected';
  reason: Reason | null;
  /** Temps recalculé (ms entiers), null si le tour n'existe pas dans la trace. */
  timeMs: number | null;
  clientTimeMs: number;
  sectorMs: (number | null)[];
}

const reject = (lap: ClientLap, reason: Reason, rec?: Lap): LapVerdict => ({
  lapN: lap.n,
  status: 'rejected',
  reason,
  timeMs: rec ? Math.round(rec.timeMs) : null,
  clientTimeMs: Math.round(lap.timeMs),
  sectorMs: rec ? rec.sectorMs.map((s) => (s === null ? null : Math.round(s))) : [],
});

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

/** Recalcule les tours de `fixes` sur `track` (portes du circuit public). */
export function recomputeLaps(fixes: readonly GpsFix[], track: Track): Lap[] {
  const engine = createTimingEngine();
  engine.setTrack(track);
  for (const fix of fixes) engine.push(fix);
  return engine.getLaps();
}

export interface VerifyInput {
  fixes: readonly GpsFix[];
  /** Circuit **public** (jamais la copie de l'utilisateur). */
  track: Track;
  clientLaps: readonly ClientLap[];
}

/** Un verdict par tour annoncé par le client. */
export function verifyLaps({ fixes, track, clientLaps }: VerifyInput): LapVerdict[] {
  const ordered = [...clientLaps].sort((a, b) => a.n - b.n);
  if (fixes.some((f) => f.source === 'replay')) {
    return ordered.map((lap) => reject(lap, 'replay_source'));
  }
  const recomputed = recomputeLaps(fixes, track);
  const byN = new Map(recomputed.map((l) => [l.n, l]));

  return ordered.map((lap): LapVerdict => {
    const rec = byN.get(lap.n);
    if (!rec) return reject(lap, 'lap_count');
    const span = fixes.slice(rec.fixRange[0], rec.fixRange[1] + 1);
    if (!rec.valid) {
      const gap = span.some((f, i) => i > 0 && f.t - (span[i - 1] as GpsFix).t > MAX_GAP_MS);
      return reject(lap, gap ? 'gap' : 'invalid_lap', rec);
    }
    if (rec.maxSpeed > MAX_LAP_SPEED_MS) return reject(lap, 'speed', rec);
    const hAcc = median(span.map((f) => f.hAcc).filter((v): v is number => v != null));
    if (hAcc !== null && hAcc > MAX_MEDIAN_HACC_M) return reject(lap, 'accuracy', rec);
    if (Math.abs(rec.timeMs - lap.timeMs) > TOLERANCE_MS) return reject(lap, 'mismatch', rec);
    return {
      lapN: lap.n,
      status: 'verified',
      reason: null,
      timeMs: Math.round(rec.timeMs),
      clientTimeMs: Math.round(lap.timeMs),
      sectorMs: rec.sectorMs.map((s) => (s === null ? null : Math.round(s))),
    };
  });
}
