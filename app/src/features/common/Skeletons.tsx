/** Loading placeholders shaped like the content they stand for (never an empty screen). */
import { View } from 'react-native';

import { Card, Screen, Skeleton, useTheme } from '@/design';

/** Stack of card-shaped blocks (activity feed, track list). */
export function ListSkeleton({
  count = 3,
  height = 120,
  testID,
}: {
  count?: number;
  height?: number;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space(3) }} testID={testID}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} height={height} radius={theme.radius.lg} />
      ))}
    </View>
  );
}

/** Whole screen while a detail loads: title, figures card, chart, list rows. */
export function DetailSkeleton({ testID }: { testID?: string }) {
  const theme = useTheme();
  return (
    <Screen scroll testID={testID}>
      <View style={{ gap: theme.space(2) }}>
        <Skeleton width="70%" height={28} />
        <Skeleton width="45%" height={16} />
      </View>
      <Card>
        <View style={{ flexDirection: 'row', gap: theme.space(4) }}>
          <Skeleton width="40%" height={44} />
          <Skeleton width="25%" height={44} />
          <Skeleton width="25%" height={44} />
        </View>
      </Card>
      <Skeleton height={180} radius={theme.radius.lg} />
      <ListSkeleton count={4} height={48} />
    </Screen>
  );
}
