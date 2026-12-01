import { useLocalSearchParams } from 'expo-router';

import { WatchScreen } from '@/features/stand/WatchScreen';

export default function WatchRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <WatchScreen code={String(code ?? '')} />;
}
