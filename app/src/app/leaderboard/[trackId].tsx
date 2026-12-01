import { useLocalSearchParams } from 'expo-router';

import { LeaderboardScreen } from '@/features/community/LeaderboardScreen';

export default function LeaderboardRoute() {
  const { trackId } = useLocalSearchParams<{ trackId: string }>();
  return <LeaderboardScreen trackId={String(trackId)} />;
}
