/** qa: the React bridge of the live controller pushes at most ~10 updates/s (real timers). */
import type { LiveController, LiveSnapshot } from '../liveSession';
import { setLiveController, useLiveStore } from '../live';

jest.mock('@/services/registry', () => ({
  getServices: () => {
    throw new Error('not used');
  },
}));

function stubController() {
  const ls = new Set<(s: LiveSnapshot) => void>();
  let snap = {
    phase: 'timing',
    sessionId: 's',
    track: null,
    learnt: false,
    state: null,
    status: {},
    laps: [],
    fixCount: 0,
    error: null,
  } as unknown as LiveSnapshot;
  const c = {
    getSnapshot: () => snap,
    subscribe: (cb: (s: LiveSnapshot) => void) => {
      ls.add(cb);
      return () => ls.delete(cb);
    },
  } as unknown as LiveController;
  const emit = () => {
    snap = { ...snap, fixCount: snap.fixCount + 1 };
    for (const l of ls) l(snap);
  };
  return { c, emit };
}

it('throttles snapshot updates fed at 100 Hz to about 10 Hz', async () => {
  const { c, emit } = stubController();
  setLiveController(c);
  let updates = 0;
  const unsub = useLiveStore.subscribe(() => {
    updates++;
  });
  const timer = setInterval(emit, 10);
  await new Promise((r) => setTimeout(r, 1000));
  clearInterval(timer);
  await new Promise((r) => setTimeout(r, 150));
  unsub();
  setLiveController(null);
  expect(updates).toBeGreaterThanOrEqual(5);
  expect(updates).toBeLessThanOrEqual(13);
});
