import { useLocalSearchParams } from 'expo-router';

import { CompareScreen } from '@/features/sessions/CompareScreen';

export default function CompareRoute() {
  const { id, a, b } = useLocalSearchParams<{ id: string; a?: string; b?: string }>();
  return <CompareScreen id={id} a={a} b={b} />;
}
