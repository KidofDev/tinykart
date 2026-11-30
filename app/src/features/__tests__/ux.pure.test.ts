/** Pure logic of the ux mission: deferred deletions, lap stepping, swipe direction. */
import type { Lap } from '@chrono/timing-core';

import {
  flushPendingDeletes,
  resetPendingDeletes,
  scheduleDelete,
  UNDO_MS,
  usePendingDeletes,
} from '../common/pendingDeletes';
import { stepLap, SWIPE_MIN_PX, swipeDirection } from '../sessions/LapSwipe';

jest.mock('react-native-gesture-handler', () => ({}));
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));

const lap = (n: number): Lap => ({
  n,
  startT: 0,
  endT: 1,
  timeMs: 1,
  distanceM: 1,
  sectorMs: [],
  maxSpeed: 1,
  minSpeed: 1,
  valid: true,
  fixRange: [0, 1],
});

describe('pending deletions', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetPendingDeletes();
  });
  afterEach(() => jest.useRealTimers());

  it('hides at once and deletes only after the undo delay', async () => {
    const commit = jest.fn(async () => {});
    scheduleDelete('session', 'a', commit);
    expect(usePendingDeletes.getState().hidden['session:a']).toBe(true);
    jest.advanceTimersByTime(UNDO_MS - 1);
    expect(commit).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    await Promise.resolve();
    expect(commit).toHaveBeenCalledTimes(1);
    // stays hidden: the list on screen may still hold the old item
    expect(usePendingDeletes.getState().hidden['session:a']).toBe(true);
  });

  it('undo cancels the deletion and shows the item again', () => {
    const commit = jest.fn(async () => {});
    const undo = scheduleDelete('track', 'b', commit);
    undo();
    jest.advanceTimersByTime(UNDO_MS * 2);
    expect(commit).not.toHaveBeenCalled();
    expect(usePendingDeletes.getState().hidden['track:b']).toBeUndefined();
  });

  it('a failed deletion shows the item again', async () => {
    scheduleDelete('kart', 'c', async () => {
      throw new Error('db');
    });
    await flushPendingDeletes();
    expect(usePendingDeletes.getState().hidden['kart:c']).toBeUndefined();
  });

  it('undo after the commit is a no-op', async () => {
    const commit = jest.fn(async () => {});
    const undo = scheduleDelete('session', 'd', commit);
    await flushPendingDeletes();
    undo();
    expect(commit).toHaveBeenCalledTimes(1);
    expect(usePendingDeletes.getState().hidden['session:d']).toBe(true);
  });
});

describe('lap stepping', () => {
  const laps = [lap(1), lap(2), lap(3)];
  it('moves and clamps', () => {
    expect(stepLap(laps, 2, 1)).toBe(3);
    expect(stepLap(laps, 3, 1)).toBe(3);
    expect(stepLap(laps, 1, -1)).toBe(1);
    expect(stepLap(laps, null, 1)).toBe(1);
    expect(stepLap([], 1, 1)).toBeNull();
  });
  it('swipe left = next, right = previous, short = nothing', () => {
    expect(swipeDirection(-SWIPE_MIN_PX)).toBe(1);
    expect(swipeDirection(SWIPE_MIN_PX + 10)).toBe(-1);
    expect(swipeDirection(10)).toBe(0);
  });
});
