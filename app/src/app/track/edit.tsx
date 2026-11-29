import { useLocalSearchParams } from 'expo-router';

import { TrackEditorScreen } from '@/features/tracks/TrackEditorScreen';

export default function TrackEditRoute() {
  const { id, sessionId } = useLocalSearchParams<{ id?: string; sessionId?: string }>();
  return <TrackEditorScreen id={id} sessionId={sessionId} />;
}
