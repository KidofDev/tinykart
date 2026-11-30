/**
 * Glue between the pure machine and the app: loads the stored run, picks the entry point, and
 * persists the state after EVERY transition (await before the screen moves on).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useSettings } from '@/features/common/hooks';
import { getAuthService } from '@/services/auth';
import type { OnboardingState, OnboardingStep, SettingsRepo } from '@/services/contracts';

import * as M from './machine';
import { loadOnboardingState, saveOnboardingState } from './persistence';

export interface OnboardingRun {
  /** null while loading; `none` = nothing to show (go home) */
  state: OnboardingState | null;
  none: boolean;
  env: M.MachineEnv;
  progress: M.Progress;
  next: (data?: Partial<OnboardingState['data']>) => Promise<OnboardingState>;
  skip: () => Promise<OnboardingState>;
  back: () => Promise<OnboardingState>;
  goTo: (step: OnboardingStep) => Promise<OnboardingState>;
  setData: (data: Partial<OnboardingState['data']>) => Promise<OnboardingState>;
  finish: () => Promise<OnboardingState>;
}

export function useOnboardingRun(repo: SettingsRepo, replay: boolean): OnboardingRun {
  const [settings] = useSettings();
  const env = useMemo<M.MachineEnv>(() => ({ accountAvailable: getAuthService().configured }), []);
  const [state, setState] = useState<OnboardingState | null>(null);
  const [none, setNone] = useState(false);
  const ref = useRef<OnboardingState | null>(null);
  // read once, at mount: later settings writes (profile, units…) must not restart the run
  const initial = useRef({
    onboardingDone: settings.onboardingDone,
    whatsNewSeen: settings.whatsNewSeen,
  });

  useEffect(() => {
    let alive = true;
    void loadOnboardingState(repo).then(async (stored) => {
      const e = M.entry({
        stored,
        ...initial.current,
        replay,
        env,
        now: Date.now(),
      });
      if (!alive) return;
      if (e.kind === 'none') {
        setNone(true);
        return;
      }
      if (e.kind === 'start') await saveOnboardingState(repo, e.state);
      if (!alive) return;
      ref.current = e.state;
      setState(e.state);
    });
    return () => {
      alive = false;
    };
  }, [repo, replay, env]);

  const apply = useCallback(
    async (fn: (s: OnboardingState) => OnboardingState) => {
      const cur = ref.current;
      if (!cur) throw new Error('onboarding not loaded');
      const nextState = fn(cur);
      ref.current = nextState;
      setState(nextState);
      await saveOnboardingState(repo, nextState);
      return nextState;
    },
    [repo],
  );

  return {
    state,
    none,
    env,
    progress: state ? M.progress(state, env) : { index: 1, total: 1 },
    next: (data) => apply((s) => M.next(s, env, Date.now(), data)),
    skip: () => apply((s) => M.skip(s, env, Date.now())),
    back: () => apply((s) => M.back(s, env)),
    goTo: (step) => apply((s) => M.goTo(s, step, env)),
    setData: (data) => apply((s) => M.setData(s, data)),
    finish: () => apply((s) => M.finish(s, Date.now())),
  };
}
