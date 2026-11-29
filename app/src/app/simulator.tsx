import { useLocalSearchParams } from 'expo-router';

import { SimulatorScreen } from '@/features/simulator/SimulatorScreen';

/** Deep link: chronokart://simulator?autostart=1&speed=4 */
export default function SimulatorRoute() {
  const { autostart, speed } = useLocalSearchParams<{ autostart?: string; speed?: string }>();
  return <SimulatorScreen autostart={autostart} speed={speed} />;
}
