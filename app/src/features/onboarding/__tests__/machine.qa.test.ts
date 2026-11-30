/**
 * Onboarding state machine — qa complements: every step skipped one by one with persistence
 * between each (JSON round trip = app killed), "what's new" in both backend configurations,
 * account step never reachable without backend, resume at every step.
 */
import { ONBOARDING_STEPS, type OnboardingState } from '@/services/contracts';

import * as M from '../machine';

const NO_BACKEND: M.MachineEnv = { accountAvailable: false };
const BACKEND: M.MachineEnv = { accountAvailable: true };
/** what the settings repo gives back after a restart */
const restart = (s: OnboardingState, env: M.MachineEnv) =>
  M.resume(JSON.parse(JSON.stringify(s)) as unknown, env)!;

describe('full run, killed after every transition', () => {
  it.each([
    ['without backend', NO_BACKEND, 7],
    ['with backend', BACKEND, 8],
  ] as const)('%s: skip each step, resume, until finished', (_, env, total) => {
    let s = M.initial('full', 1);
    const seen: string[] = [];
    let guard = 0;
    while (!M.isFinished(s)) {
      seen.push(s.step);
      expect(M.progress(s, env)).toEqual({ index: seen.length, total });
      s = restart(M.skip(s, env, 100 + guard), env);
      if (++guard > 20) throw new Error('loop');
    }
    expect(seen).toEqual(M.stepsFor('full', env));
    expect(seen).toHaveLength(total);
    expect(s.finishedAt).toBe(100 + total - 1);
    expect(new Set(s.skipped)).toEqual(new Set(seen));
    expect(s.completed).toEqual([]);
    if (env === NO_BACKEND) expect(seen).not.toContain('account');
  });

  it('every step resumes at the same place with the answers', () => {
    for (const step of ONBOARDING_STEPS) {
      const s: OnboardingState = {
        ...M.initial('full', 5),
        step,
        completed: ['welcome'],
        skipped: ['profile'],
        data: { source: 'kartbox', trackId: 't9', trialDone: true },
      };
      const env = BACKEND;
      expect(restart(s, env)).toEqual(s);
    }
  });

  it('the shortest path of the E2E subflow: welcome "Start" then Skip x5 then the recap', () => {
    let s = M.next(M.initial('full', 1), NO_BACKEND, 2);
    for (let i = 0; i < 5; i++) s = M.skip(s, NO_BACKEND, 3);
    expect(s.step).toBe('done');
    expect(M.isLast(s, NO_BACKEND)).toBe(true);
    s = M.finish(s, 4);
    expect(M.isFinished(s)).toBe(true);
    expect(s.completed).toEqual(['welcome', 'done']);
  });

  it('a step hidden while the app was closed (backend removed) is jumped over on resume', () => {
    const s = { ...M.initial('full', 1), step: 'account' as const };
    expect(restart(s, NO_BACKEND).step).toBe('profile');
    expect(M.progress(restart(s, NO_BACKEND), NO_BACKEND)).toEqual({ index: 2, total: 7 });
  });
});

describe("what's new", () => {
  it('with backend: welcome → account → finished; back works; skip on account finishes', () => {
    let s = M.initial('whatsNew', 1);
    expect(M.progress(s, BACKEND)).toEqual({ index: 1, total: 2 });
    s = M.next(s, BACKEND, 2);
    expect(s.step).toBe('account');
    expect(M.back(s, BACKEND).step).toBe('welcome');
    const skipped = M.skip(s, BACKEND, 3);
    expect(M.isFinished(skipped)).toBe(true);
    expect(skipped.skipped).toEqual(['account']);
  });

  it('without backend: a single screen, closing it finishes', () => {
    const s = M.initial('whatsNew', 1);
    expect(M.stepsFor('whatsNew', NO_BACKEND)).toEqual(['welcome']);
    expect(M.isLast(s, NO_BACKEND)).toBe(true);
    expect(M.isFinished(M.next(s, NO_BACKEND, 2))).toBe(true);
    expect(M.goTo(s, 'profile', NO_BACKEND)).toBe(s);
  });

  it('a whatsNew run stopped on the account step, backend gone: back to the only screen', () => {
    const s = { ...M.initial('whatsNew', 1), step: 'account' as const };
    expect(restart(s, NO_BACKEND).step).toBe('welcome');
  });

  it('an unfinished whatsNew run is resumed, not restarted', () => {
    const stored = { ...M.initial('whatsNew', 1), step: 'account' as const };
    const e = M.entry({
      stored,
      onboardingDone: true,
      whatsNewSeen: null,
      replay: false,
      env: BACKEND,
      now: 9,
    });
    expect(e).toEqual({ kind: 'resume', state: stored });
  });
});

describe('account skipped without backend', () => {
  it('next/skip from welcome go straight to profile; goTo(account) is ignored', () => {
    const s = M.initial('full', 1);
    expect(M.next(s, NO_BACKEND, 2).step).toBe('profile');
    expect(M.skip(s, NO_BACKEND, 2).step).toBe('profile');
    const p = M.next(s, NO_BACKEND, 2);
    expect(M.goTo(p, 'account', NO_BACKEND)).toBe(p);
    expect(M.back(p, NO_BACKEND).step).toBe('welcome');
  });
});

describe('finish written but app killed before the settings write', () => {
  // OnboardingScreen.complete(): run.finish() is persisted, THEN settings.onboardingDone. A kill
  // between the two leaves a finished run with onboardingDone === false. BUGS.md (qa, vague 2):
  // the whole onboarding restarts from the welcome slides instead of considering it done.
  it.failing('a finished stored run counts as done (no full restart)', () => {
    const finished = M.finish({ ...M.initial('full', 1), step: 'done' }, 2);
    const e = M.entry({
      stored: finished,
      onboardingDone: false,
      whatsNewSeen: null,
      replay: false,
      env: NO_BACKEND,
      now: 3,
    });
    expect(e.kind).not.toBe('start');
  });
});
