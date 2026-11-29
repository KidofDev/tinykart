import { useLocalSearchParams } from 'expo-router';

import { TrackDetailScreen } from '@/features/tracks/TrackDetailScreen';

export default function TrackRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TrackDetailScreen id={id} />;
}
