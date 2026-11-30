import { useLocalSearchParams } from 'expo-router';

import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';

/** `/onboarding` (first launch, resume, "what's new") and `/onboarding?replay=1` (replay). */
export default function OnboardingRoute() {
  const { replay } = useLocalSearchParams<{ replay?: string }>();
  return <OnboardingScreen replay={replay === '1'} />;
}
