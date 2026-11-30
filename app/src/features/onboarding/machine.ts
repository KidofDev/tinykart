/**
 * Onboarding state machine (pure, no React, no I/O). The screen persists the returned state in
 * `repos.settings` under `ONBOARDING_STATE_KEY` after every transition, so a killed app resumes
 * at the right step (`resume`).
 *
 * Sequences:
 * - `full`: the 8 steps of `ONBOARDING_STEPS`, without `account` when no backend is configured;
 * - `whatsNew` (existing user after the update): `welcome` (the "what's new" screen) then
 *   `account` (only when configured).
 * Every step can be skipped. Leaving the last step finishes the run (`finishedAt`).
 */
import { ONBOARDING_STEPS, type OnboardingState, type OnboardingStep } from '@/services/contracts';

export const ONBOARDING_STATE_KEY = 'onboarding.state';
/** Value written to `settings.whatsNewSeen` once the "what's new" screen is done (or skipped). */
export const WHATS_NEW_VERSION = '2.0';

export type OnboardingMode = OnboardingState['mode'];

export interface MachineEnv {
  /** `getAuthService().configured`: false hides the account step */
  accountAvailable: boolean;
}

export interface Progress {
  /** 1-based position of the current step among the visible ones */
  index: number;
  total: number;
}

export function stepsFor(mode: OnboardingMode, env: MachineEnv): OnboardingStep[] {
  const base: readonly OnboardingStep[] =
    mode === 'full' ? ONBOARDING_STEPS : (['welcome', 'account'] as const);
  return base.filter((s) => s !== 'account' || env.accountAvailable);
}

export function initial(mode: OnboardingMode, now: number): OnboardingState {
  return {
    version: 1,
    mode,
    step: 'welcome',
    completed: [],
    skipped: [],
    data: {},
    startedAt: now,
    finishedAt: null,
  };
}

export function isFinished(s: OnboardingState): boolean {
  return s.finishedAt != null;
}

const without = (list: readonly OnboardingStep[], step: OnboardingStep) =>
  list.filter((x) => x !== step);
const withStep = (list: readonly OnboardingStep[], step: OnboardingStep) =>
  list.includes(step) ? [...list] : [...list, step];

/** Index of the current step in the visible sequence (-1 when it is not part of it). */
function indexOf(s: OnboardingState, env: MachineEnv): number {
  return stepsFor(s.mode, env).indexOf(s.step);
}

function advance(s: OnboardingState, env: MachineEnv, now: number): OnboardingState {
  if (isFinished(s)) return s;
  const steps = stepsFor(s.mode, env);
  const i = steps.indexOf(s.step);
  const nextStep = steps[i + 1];
  if (nextStep === undefined) return { ...s, finishedAt: now };
  return { ...s, step: nextStep };
}

/** Current step done → following step (or finish after the last one). */
export function next(
  s: OnboardingState,
  env: MachineEnv,
  now: number,
  data?: Partial<OnboardingState['data']>,
): OnboardingState {
  if (isFinished(s)) return s;
  const marked: OnboardingState = {
    ...s,
    completed: withStep(s.completed, s.step),
    skipped: without(s.skipped, s.step),
    data: data ? { ...s.data, ...data } : s.data,
  };
  return advance(marked, env, now);
}

/** Current step passed without answering → following step (or finish). */
export function skip(s: OnboardingState, env: MachineEnv, now: number): OnboardingState {
  if (isFinished(s)) return s;
  const marked: OnboardingState = {
    ...s,
    skipped: withStep(s.skipped, s.step),
    completed: without(s.completed, s.step),
  };
  return advance(marked, env, now);
}

/** Ends the run now (last step done, or "what's new" closed early). */
export function finish(s: OnboardingState, now: number): OnboardingState {
  if (isFinished(s)) return s;
  return {
    ...s,
    completed: withStep(s.completed, s.step),
    skipped: without(s.skipped, s.step),
    finishedAt: now,
  };
}

/** Previous visible step; no-op on the first one. */
export function back(s: OnboardingState, env: MachineEnv): OnboardingState {
  if (isFinished(s)) return s;
  const steps = stepsFor(s.mode, env);
  const i = steps.indexOf(s.step);
  if (i <= 0) return i === 0 ? s : { ...s, step: steps[0]! };
  return { ...s, step: steps[i - 1]! };
}

/** Jump to a visible step (recap "edit" links); unknown / hidden steps are ignored. */
export function goTo(s: OnboardingState, step: OnboardingStep, env: MachineEnv): OnboardingState {
  if (isFinished(s)) return s;
  if (!stepsFor(s.mode, env).includes(step)) return s;
  return { ...s, step };
}

/** Merges answers without moving. */
export function setData(
  s: OnboardingState,
  data: Partial<OnboardingState['data']>,
): OnboardingState {
  return { ...s, data: { ...s.data, ...data } };
}

export function progress(s: OnboardingState, env: MachineEnv): Progress {
  const steps = stepsFor(s.mode, env);
  const i = steps.indexOf(s.step);
  return { index: Math.max(0, i) + 1, total: steps.length };
}

export function isFirst(s: OnboardingState, env: MachineEnv): boolean {
  return indexOf(s, env) <= 0;
}

export function isLast(s: OnboardingState, env: MachineEnv): boolean {
  const steps = stepsFor(s.mode, env);
  return steps.indexOf(s.step) === steps.length - 1;
}

const STEP_SET = new Set<string>(ONBOARDING_STEPS);
const isStep = (x: unknown): x is OnboardingStep => typeof x === 'string' && STEP_SET.has(x);
const stepList = (x: unknown): OnboardingStep[] =>
  Array.isArray(x) ? [...new Set(x.filter(isStep))] : [];

/**
 * Validates a stored value (anything read back from the settings repo). Returns null when it is
 * not a version-1 state. A step that became hidden (backend no longer configured) moves to the
 * next visible one, so the app never resumes on a screen it cannot show.
 */
export function resume(stored: unknown, env: MachineEnv): OnboardingState | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const o = stored as Record<string, unknown>;
  if (o.version !== 1) return null;
  if (o.mode !== 'full' && o.mode !== 'whatsNew') return null;
  if (!isStep(o.step)) return null;
  const rawData = (typeof o.data === 'object' && o.data !== null ? o.data : {}) as Record<
    string,
    unknown
  >;
  const data: OnboardingState['data'] = {};
  if (rawData.source === 'kartbox' || rawData.source === 'phone') data.source = rawData.source;
  if (typeof rawData.trackId === 'string' || rawData.trackId === null)
    data.trackId = rawData.trackId;
  if (typeof rawData.trialDone === 'boolean') data.trialDone = rawData.trialDone;
  const state: OnboardingState = {
    version: 1,
    mode: o.mode,
    step: o.step,
    completed: stepList(o.completed),
    skipped: stepList(o.skipped),
    data,
    startedAt: typeof o.startedAt === 'number' ? o.startedAt : 0,
    finishedAt: typeof o.finishedAt === 'number' ? o.finishedAt : null,
  };
  if (isFinished(state)) return state;
  const steps = stepsFor(state.mode, env);
  if (steps.includes(state.step)) return state;
  // hidden step: go to the first visible step after it in the canonical order
  const canonical = state.mode === 'full' ? ONBOARDING_STEPS : (['welcome', 'account'] as const);
  const after = canonical.slice(canonical.indexOf(state.step) + 1).find((x) => steps.includes(x));
  return after ? { ...state, step: after } : { ...state, step: steps[steps.length - 1]! };
}

/** What the onboarding route should show when opened. */
export type Entry =
  | { kind: 'resume'; state: OnboardingState }
  | { kind: 'start'; state: OnboardingState }
  | { kind: 'none' };

/**
 * Decides the entry point:
 * - `replay` (`/onboarding?replay=1`) → fresh full run, data untouched;
 * - an unfinished stored run → resume it;
 * - onboarding never done → fresh full run;
 * - onboarding done, no stored run and "what's new" not seen → `whatsNew`;
 * - otherwise nothing to show (go home).
 */
export function entry(opts: {
  stored: unknown;
  onboardingDone: boolean;
  whatsNewSeen: string | null;
  replay: boolean;
  env: MachineEnv;
  now: number;
}): Entry {
  if (opts.replay) return { kind: 'start', state: initial('full', opts.now) };
  const st = resume(opts.stored, opts.env);
  if (st && !isFinished(st)) return { kind: 'resume', state: st };
  if (!opts.onboardingDone) return { kind: 'start', state: initial('full', opts.now) };
  if (!st && opts.whatsNewSeen !== WHATS_NEW_VERSION)
    return { kind: 'start', state: initial('whatsNew', opts.now) };
  return { kind: 'none' };
}
