import { useLocalSearchParams } from 'expo-router';

import { SimulatorScreen } from '@/features/simulator/SimulatorScreen';

/**
 * Deep link: chronokart://simulator?autostart=1&speed=4
 * `flashHoldMs` (store captures only) keeps the Live lap flash visible longer.
 */
export default function SimulatorRoute() {
  const { autostart, speed, flashHoldMs } = useLocalSearchParams<{
    autostart?: string;
    speed?: string;
    flashHoldMs?: string;
  }>();
  return <SimulatorScreen autostart={autostart} speed={speed} flashHoldMs={flashHoldMs} />;
}
