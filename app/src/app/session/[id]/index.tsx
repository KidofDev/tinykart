import { useLocalSearchParams } from 'expo-router';

import { SessionDetailScreen } from '@/features/sessions/SessionDetailScreen';

export default function SessionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SessionDetailScreen id={id} />;
}
