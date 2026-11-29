import { useLocalSearchParams } from 'expo-router';

import { SummaryScreen } from '@/features/sessions/SummaryScreen';

export default function SummaryRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SummaryScreen id={id} />;
}
