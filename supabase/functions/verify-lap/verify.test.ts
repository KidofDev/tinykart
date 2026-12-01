import { assertEquals } from '@std/assert';
import { type GpsFix, simulateSessionDetailed } from '../_shared/vendor/timing-core/index.ts';
import { session, track } from './fixtures.ts';
import { ALGO_VERSION, MAX_GAP_MS, recomputeLaps, TOLERANCE_MS, verifyLaps } from './verify.ts';

const toClient = (fixes: GpsFix[]) =>
  recomputeLaps(fixes, track).map((l) => ({ n: l.n, timeMs: l.timeMs }));

Deno.test('tours honnêtes : tous vérifiés avec le temps recalculé', () => {
  const { fixes } = session();
  const clientLaps = toClient(fixes);
  assertEquals(clientLaps.length >= 3, true);
  const verdicts = verifyLaps({ fixes, track, clientLaps });
  assertEquals(
    verdicts.map((v) => v.status),
    clientLaps.map(() => 'verified'),
  );
  for (const v of verdicts) {
    assertEquals(v.reason, null);
    assertEquals(Math.abs((v.timeMs as number) - v.clientTimeMs) <= 1, true);
    assertEquals(v.sectorMs.length, track.splits.length + 1);
  }
});

Deno.test(`tolérance : ${TOLERANCE_MS} ms acceptés, au-delà rejeté en mismatch`, () => {
  const { fixes } = session();
  const real = toClient(fixes);
  const within = real.map((l) => ({ ...l, timeMs: l.timeMs + TOLERANCE_MS - 1 }));
  assertEquals(
    verifyLaps({ fixes, track, clientLaps: within }).every((v) => v.status === 'verified'),
    true,
  );
  const over = real.map((l, i) => (i === 1 ? { ...l, timeMs: l.timeMs - 40 } : l));
  const verdicts = verifyLaps({ fixes, track, clientLaps: over });
  assertEquals(verdicts[1]?.status, 'rejected');
  assertEquals(verdicts[1]?.reason, 'mismatch');
  assertEquals(verdicts[0]?.status, 'verified');
  // le temps affiché au classement est celui recalculé, jamais celui du client
  assertEquals(Math.abs((verdicts[1]?.timeMs as number) - (real[1]?.timeMs as number)) <= 1, true);
});

Deno.test('tour inventé (absent de la trace) : lap_count', () => {
  const { fixes } = session();
  const real = toClient(fixes);
  const fake = [...real, { n: real.length + 5, timeMs: 30_000 }];
  const verdicts = verifyLaps({ fixes, track, clientLaps: fake });
  const last = verdicts[verdicts.length - 1];
  assertEquals([last?.status, last?.reason, last?.timeMs], ['rejected', 'lap_count', null]);
});

Deno.test('trace rejouée (source replay) : tout est rejeté', () => {
  const { fixes } = session();
  const replay = fixes.map((f) => ({ ...f, source: 'replay' as const }));
  const verdicts = verifyLaps({ fixes: replay, track, clientLaps: toClient(fixes) });
  assertEquals([...new Set(verdicts.map((v) => v.reason))], ['replay_source']);
});

Deno.test('trou GPS dans un tour : gap', () => {
  const { fixes } = session();
  const real = toClient(fixes);
  const lap2 = recomputeLaps(fixes, track)[1]!;
  const mid = Math.floor((lap2.fixRange[0] + lap2.fixRange[1]) / 2);
  // retire ~3 s de points au milieu du tour 2 (les temps ne bougent pas : trou réel)
  const holed = fixes.filter((_, i) => i < mid || i >= mid + 3 * 25 + 1);
  const verdicts = verifyLaps({ fixes: holed, track, clientLaps: real });
  const v = verdicts.find((x) => x.lapN === 2);
  assertEquals(v?.status, 'rejected');
  assertEquals(v?.reason === 'gap' || v?.reason === 'invalid_lap', true);
  assertEquals(MAX_GAP_MS, 2000);
});

Deno.test('précision GPS médiocre : accuracy', () => {
  const { fixes } = session();
  const bad = fixes.map((f) => ({ ...f, hAcc: 40 }));
  const verdicts = verifyLaps({ fixes: bad, track, clientLaps: toClient(fixes) });
  // le moteur ignore les points au-delà de maxHAccM (25 m) : les tours disparaissent ou sont rejetés
  assertEquals(
    verdicts.every((v) => v.status === 'rejected'),
    true,
  );
  const meh = fixes.map((f) => ({ ...f, hAcc: 18 }));
  const v2 = verifyLaps({ fixes: meh, track, clientLaps: toClient(fixes) });
  assertEquals(
    v2.every((v) => v.reason === 'accuracy'),
    true,
  );
});

Deno.test('vitesse impossible (> 60 m/s) : speed', () => {
  const { fixes } = session();
  const clientLaps = toClient(fixes);
  const fast = fixes.map((f) => ({ ...f, speed: 95 }));
  const verdicts = verifyLaps({ fixes: fast, track, clientLaps });
  assertEquals(
    verdicts.map((v) => v.reason as string | null),
    clientLaps.map(() => 'speed'),
  );
});

Deno.test('aucun tour client : liste vide', () => {
  assertEquals(verifyLaps({ fixes: session().fixes, track, clientLaps: [] }), []);
});

Deno.test('algo_version renseignée', () => {
  assertEquals(ALGO_VERSION.startsWith('timing-core@'), true);
});

Deno.test('performance : 90 000 points (1 h à 25 Hz) recalculés en moins de 2 s de CPU', () => {
  const { fixes } = simulateSessionDetailed({
    track,
    laps: 58,
    hz: 25,
    lapTimeMs: 62_000,
    seed: 3,
  });
  const t0 = performance.now();
  const laps = recomputeLaps(fixes, track);
  const ms = performance.now() - t0;
  console.log(`recalcul ${fixes.length} points, ${laps.length} tours : ${ms.toFixed(0)} ms`);
  assertEquals(laps.length >= 55, true);
  assertEquals(ms < 2000, true);
});
