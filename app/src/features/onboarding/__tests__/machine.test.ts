/** Onboarding machine, pairing reducer, permission queue and track filter (pure). */
import type { Track } from '@chrono/timing-core';

import { ONBOARDING_STEPS, type OnboardingState } from '@/services/contracts';

import * as M from '../machine';
import { milestonesReached, PAIRING_INITIAL, pairingReducer, type PairingState } from '../pairing';
import { needsNotificationPermission, permissionQueue } from '../permissionSteps';
import { filterTracks } from '../trackDetect';

const ON = { accountAvailable: true };
const OFF = { accountAvailable: false };
const T0 = 1_000;

/** Simulated app restart: what the settings repo gives back is plain JSON. */
const reload = (s: OnboardingState, env = ON) => M.resume(JSON.parse(JSON.stringify(s)), env);

describe('stepsFor / progress', () => {
  it('full run has the 8 steps with an account backend, 7 without', () => {
    expect(M.stepsFor('full', ON)).toEqual([...ONBOARDING_STEPS]);
    expect(M.stepsFor('full', OFF)).toEqual(ONBOARDING_STEPS.filter((s) => s !== 'account'));
  });

  it("what's new is the short screen, plus the account offer when available", () => {
    expect(M.stepsFor('whatsNew', ON)).toEqual(['welcome', 'account']);
    expect(M.stepsFor('whatsNew', OFF)).toEqual(['welcome']);
  });

  it('progress counts visible steps (1-based)', () => {
    const s = M.initial('full', T0);
    expect(M.progress(s, ON)).toEqual({ index: 1, total: 8 });
    expect(M.progress(M.next(s, OFF, T0), OFF)).toEqual({ index: 2, total: 7 });
    expect(M.progress({ ...s, step: 'done' }, ON)).toEqual({ index: 8, total: 8 });
  });
});

describe('transitions', () => {
  it('initial state', () => {
    expect(M.initial('full', T0)).toEqual({
      version: 1,
      mode: 'full',
      step: 'welcome',
      completed: [],
      skipped: [],
      data: {},
      startedAt: T0,
      finishedAt: null,
    });
  });

  it('next walks every step in order and finishes after the last one', () => {
    let s = M.initial('full', T0);
    const seen = [s.step];
    while (!M.isFinished(s)) {
      s = M.next(s, ON, T0 + 1);
      if (!M.isFinished(s)) seen.push(s.step);
    }
    expect(seen).toEqual([...ONBOARDING_STEPS]);
    expect(s.finishedAt).toBe(T0 + 1);
    expect(s.completed).toEqual([...ONBOARDING_STEPS]);
    expect(s.skipped).toEqual([]);
  });

  it('the account step is jumped over when no backend is configured', () => {
    const s = M.next(M.initial('full', T0), OFF, T0);
    expect(s.step).toBe('profile');
    expect(M.back(s, OFF).step).toBe('welcome');
  });

  it('next merges answers', () => {
    const s = M.next({ ...M.initial('full', T0), step: 'hardware' }, ON, T0, { source: 'kartbox' });
    expect(s.step).toBe('track');
    expect(s.data).toEqual({ source: 'kartbox' });
  });

  it('every step can be skipped, and the run ends', () => {
    let s = M.initial('full', T0);
    for (let i = 0; i < 8; i++) s = M.skip(s, ON, T0 + 2);
    expect(M.isFinished(s)).toBe(true);
    expect(s.skipped).toEqual([...ONBOARDING_STEPS]);
    expect(s.completed).toEqual([]);
  });

  it('skip after complete (and complete after skip) keeps one status per step', () => {
    let s = M.next(M.initial('full', T0), ON, T0); // welcome completed
    s = M.back(s, ON);
    s = M.skip(s, ON, T0); // welcome now skipped
    expect(s.completed).not.toContain('welcome');
    expect(s.skipped).toContain('welcome');
    s = M.next(M.back(s, ON), ON, T0);
    expect(s.completed).toContain('welcome');
    expect(s.skipped).not.toContain('welcome');
  });

  it('back is a no-op on the first step and goes to the previous one otherwise', () => {
    const s = M.initial('full', T0);
    expect(M.back(s, ON)).toBe(s);
    expect(M.back({ ...s, step: 'trial' }, ON).step).toBe('track');
    expect(M.isFirst(s, ON)).toBe(true);
    expect(M.isLast({ ...s, step: 'done' }, ON)).toBe(true);
  });

  it('goTo only accepts visible steps', () => {
    const s = { ...M.initial('full', T0), step: 'done' as const };
    expect(M.goTo(s, 'profile', ON).step).toBe('profile');
    expect(M.goTo(s, 'account', OFF)).toBe(s);
  });

  it('finish ends the run at once; finished runs no longer move', () => {
    const f = M.finish(M.initial('whatsNew', T0), T0 + 5);
    expect(f.finishedAt).toBe(T0 + 5);
    expect(f.completed).toEqual(['welcome']);
    expect(M.next(f, ON, T0 + 9)).toBe(f);
    expect(M.skip(f, ON, T0 + 9)).toBe(f);
    expect(M.back(f, ON)).toBe(f);
    expect(M.goTo(f, 'account', ON)).toBe(f);
    expect(M.finish(f, T0 + 9)).toBe(f);
  });

  it('setData merges without moving', () => {
    const s = M.setData(M.initial('full', T0), { trialDone: true });
    expect(s.step).toBe('welcome');
    expect(s.data.trialDone).toBe(true);
  });
});

describe('resume (restart)', () => {
  it('resumes at the same step with the same answers after a restart', () => {
    let s = M.initial('full', T0);
    s = M.next(s, ON, T0);
    s = M.skip(s, ON, T0);
    s = M.next(s, ON, T0);
    s = M.next(s, ON, T0);
    s = M.next(s, ON, T0, { source: 'phone' });
    expect(s.step).toBe('track');
    expect(reload(s)).toEqual(s);
  });

  it('rejects anything that is not a v1 state', () => {
    expect(M.resume(null, ON)).toBeNull();
    expect(M.resume('x', ON)).toBeNull();
    expect(M.resume({ ...M.initial('full', T0), version: 2 }, ON)).toBeNull();
    expect(M.resume({ ...M.initial('full', T0), mode: 'other' }, ON)).toBeNull();
    expect(M.resume({ ...M.initial('full', T0), step: 'nope' }, ON)).toBeNull();
  });

  it('cleans malformed fields', () => {
    const r = M.resume(
      {
        version: 1,
        mode: 'full',
        step: 'profile',
        completed: ['welcome', 'welcome', 'bogus'],
        skipped: 'x',
        data: { source: 'car', trackId: 4, trialDone: true },
      },
      ON,
    );
    expect(r).toEqual({
      version: 1,
      mode: 'full',
      step: 'profile',
      completed: ['welcome'],
      skipped: [],
      data: { trialDone: true },
      startedAt: 0,
      finishedAt: null,
    });
  });

  it('a stored account step moves on when the backend disappeared', () => {
    const s = { ...M.initial('full', T0), step: 'account' as const };
    expect(reload(s, OFF)?.step).toBe('profile');
    const w = { ...M.initial('whatsNew', T0), step: 'account' as const };
    expect(reload(w, OFF)?.step).toBe('welcome');
  });
});

describe('entry', () => {
  const base = { onboardingDone: false, whatsNewSeen: null, replay: false, env: ON, now: T0 };

  it('new user: full run from welcome', () => {
    const e = M.entry({ ...base, stored: null });
    expect(e.kind).toBe('start');
    expect(e.kind !== 'none' && e.state.mode).toBe('full');
  });

  it('unfinished stored run: resume it', () => {
    const st = { ...M.initial('full', 5), step: 'trial' as const };
    const e = M.entry({ ...base, stored: st });
    expect(e).toEqual({ kind: 'resume', state: st });
  });

  it("existing user without any stored run and what's new not seen: whatsNew", () => {
    const e = M.entry({ ...base, onboardingDone: true, stored: null });
    expect(e.kind === 'start' && e.state.mode).toBe('whatsNew');
  });

  it("new users never see what's new (their run is stored), nor users who saw it", () => {
    const finished = M.finish(M.initial('full', 1), 2);
    expect(M.entry({ ...base, onboardingDone: true, stored: finished }).kind).toBe('none');
    expect(
      M.entry({ ...base, onboardingDone: true, whatsNewSeen: M.WHATS_NEW_VERSION, stored: null })
        .kind,
    ).toBe('none');
  });

  it('replay restarts a full run even when everything is done', () => {
    const finished = M.finish(M.initial('full', 1), 2);
    const e = M.entry({
      ...base,
      onboardingDone: true,
      whatsNewSeen: M.WHATS_NEW_VERSION,
      stored: finished,
      replay: true,
    });
    expect(e.kind === 'start' && e.state).toEqual(M.initial('full', T0));
  });
});

describe('pairing reducer', () => {
  const box = (id: string, rssi: number | null) => ({ id, name: `KartBox ${id}`, rssi });
  const run = (...events: Parameters<typeof pairingReducer>[1][]) =>
    events.reduce<PairingState>(pairingReducer, PAIRING_INITIAL);

  it('happy path: scan, found (strongest first), connect, battery', () => {
    let s = run({ type: 'scanStarted' }, { type: 'found', box: box('a', -80) });
    s = pairingReducer(s, { type: 'found', box: box('b', -50) });
    s = pairingReducer(s, { type: 'found', box: box('a', -40) });
    expect(s.phase).toBe('found');
    expect(s.boxes.map((b) => b.id)).toEqual(['a', 'b']);
    s = pairingReducer(s, { type: 'connect', id: 'a' });
    expect(s.phase).toBe('connecting');
    s = pairingReducer(s, { type: 'connected' });
    expect(milestonesReached(s.phase)).toBe(4);
    s = pairingReducer(s, { type: 'battery', pct: 76, charging: false });
    expect(s).toMatchObject({ phase: 'ready', boxId: 'a', batteryPct: 76 });
    expect(milestonesReached(s.phase)).toBe(5);
  });

  it('timeout only matters while nothing was found', () => {
    expect(run({ type: 'scanStarted' }, { type: 'scanTimeout' }).phase).toBe('notFound');
    expect(
      run({ type: 'scanStarted' }, { type: 'found', box: box('a', null) }, { type: 'scanTimeout' })
        .phase,
    ).toBe('found');
  });

  it('ignores late events and resets on retry', () => {
    expect(run({ type: 'found', box: box('a', -1) }).phase).toBe('intro');
    expect(run({ type: 'battery', pct: 1, charging: true }).phase).toBe('intro');
    expect(run({ type: 'connected' }).phase).toBe('intro');
    expect(run({ type: 'denied' }).phase).toBe('denied');
    expect(run({ type: 'failed' }, { type: 'retry' })).toEqual(PAIRING_INITIAL);
    expect(milestonesReached('intro')).toBe(0);
    expect(milestonesReached('notFound')).toBe(1);
    expect(milestonesReached('failed')).toBe(3);
  });
});

describe('permissions queue', () => {
  it('location always, Bluetooth for the KartBox, notifications when needed, then screen off', () => {
    expect(permissionQueue({ source: undefined, notifications: false })).toEqual([
      'location',
      'screenOff',
    ]);
    expect(permissionQueue({ source: 'kartbox', notifications: true })).toEqual([
      'location',
      'bluetooth',
      'notifications',
      'screenOff',
    ]);
  });

  it('notifications are a runtime permission on Android 13+ only', () => {
    expect(needsNotificationPermission('android', 33)).toBe(true);
    expect(needsNotificationPermission('android', 32)).toBe(false);
    expect(needsNotificationPermission('ios', 0)).toBe(false);
  });
});

describe('track filter', () => {
  const tr = (id: string, name: string) => ({ id, name }) as Track;
  it('sorts by name and ignores case and accents', () => {
    const list = [tr('1', 'Varennes'), tr('2', 'Écuelles'), tr('3', 'Angerville')];
    expect(filterTracks(list, '').map((t) => t.id)).toEqual(['3', '2', '1']);
    expect(filterTracks(list, 'ecu').map((t) => t.id)).toEqual(['2']);
    expect(filterTracks(list, 'zzz')).toEqual([]);
  });
});
