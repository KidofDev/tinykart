import {
  createDemoTrack,
  createTimingEngine,
  gateFromHeading,
  simulateSessionDetailed,
  type GpsFix,
  type TimingEvent,
  type Track,
} from '../src';

export const ORIGIN = { lat: 46.2, lon: 2.2 };

/** Track without outline: the simulator drives an oval through the start line. */
export function ovalTrack(direction: -1 | 0 | 1 = 1, id = 'oval'): Track {
  return {
    id,
    name: 'Oval',
    start: gateFromHeading(ORIGIN, 90, 15),
    direction,
    splits: [],
    outline: null,
    source: 'user',
    createdAt: 0,
    updatedAt: 0,
  };
}

export const demo = createDemoTrack();

export function sim(
  opts: Partial<Parameters<typeof simulateSessionDetailed>[0]> = {},
): ReturnType<typeof simulateSessionDetailed> {
  return simulateSessionDetailed({
    track: demo,
    laps: 4,
    hz: 25,
    lapTimeMs: 48000,
    ...opts,
  });
}

export function runEngine(
  track: Track | null,
  fixes: readonly GpsFix[],
  opts?: Parameters<typeof createTimingEngine>[0],
) {
  const engine = createTimingEngine(opts);
  if (track) engine.setTrack(track);
  const events: TimingEvent[] = [];
  for (const f of fixes) events.push(...engine.push(f));
  return { engine, events, laps: engine.getLaps() };
}

export function maxAbs(xs: number[]): number {
  return xs.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
}
