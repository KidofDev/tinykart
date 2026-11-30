/** Reads / writes the onboarding run in the settings repo (key `onboarding.state`). */
import type { OnboardingState, SettingsRepo } from '@/services/contracts';

import { ONBOARDING_STATE_KEY } from './machine';

export async function loadOnboardingState(repo: SettingsRepo): Promise<unknown> {
  try {
    return await repo.get<unknown>(ONBOARDING_STATE_KEY, null);
  } catch {
    return null;
  }
}

export async function saveOnboardingState(
  repo: SettingsRepo,
  state: OnboardingState,
): Promise<void> {
  try {
    await repo.set(ONBOARDING_STATE_KEY, state);
  } catch {
    // a failed write only costs the resume point; the run goes on
  }
}
