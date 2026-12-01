// Données de test : circuit de démonstration et session simulée.
import {
  createDemoTrack,
  type GpsFix,
  simulateSessionDetailed,
} from '../_shared/vendor/timing-core/index.ts';

export const track = createDemoTrack({ lat: 46.2, lon: 2.2 }, 'public-demo', 1);

/**
 * Session simulée à 25 Hz. Le simulateur étiquette ses points `replay` : on les présente comme
 * venant d'un boîtier KartBox avec une précision réaliste.
 */
export function session(lapTimeMs = 62_000, laps = 4) {
  const sim = simulateSessionDetailed({ track, laps, hz: 25, lapTimeMs, seed: 7 });
  const fixes: GpsFix[] = sim.fixes.map((f) => ({ ...f, source: 'kartbox', hAcc: 1.2 }));
  return { ...sim, fixes };
}
