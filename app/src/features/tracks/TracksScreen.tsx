/** Track library: list (pull to refresh), or an empty state that says how to get a first track. */
import { RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import {
  Button,
  EmptyState,
  FadeInItem,
  IconButton,
  ListItem,
  Screen,
  Text,
  TraceThumbnail,
  useTheme,
} from '@/design';
import { distance, lap } from '@/features/common/format';
import { useFocusData, useServices, useSettings } from '@/features/common/hooks';
import { LoadError } from '@/features/common/LoadError';
import { useHidden } from '@/features/common/pendingDeletes';
import { ListSkeleton } from '@/features/common/Skeletons';
import { useStartSession } from '@/features/common/useStartSession';

export function TracksScreen() {
  const { t } = useTranslation('tracks');
  const theme = useTheme();
  const s = useServices();
  const [settings] = useSettings();
  const { start, sheet } = useStartSession();
  const trackHidden = useHidden('track');
  const { data, loading, error, reload, refreshing, refresh } = useFocusData(async () => {
    const [tracks, records] = await Promise.all([
      s.repos.tracks.list(),
      s.repos.sessions.records(),
    ]);
    return { tracks, records };
  });

  const tracks = (data?.tracks ?? []).filter((x) => !trackHidden(x.id));
  const create = () => router.push('/track/edit');
  return (
    <Screen
      scroll
      contentStyle={{ gap: theme.space(4) }}
      testID="tracks-screen"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={theme.colors.accent}
          colors={[theme.colors.accent]}
          progressBackgroundColor={theme.colors.surface}
        />
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(2) }}>
        <Text variant="display" accessibilityRole="header" style={{ flex: 1 }}>
          {t('title')}
        </Text>
        {tracks.length > 0 ? (
          <IconButton
            icon="plus"
            variant="filled"
            accessibilityLabel={t('create')}
            onPress={create}
            testID="tracks-create"
          />
        ) : null}
      </View>

      {!data && loading ? <ListSkeleton count={4} height={64} testID="tracks-skeleton" /> : null}
      {!data && error ? <LoadError onRetry={reload} /> : null}

      {data && tracks.length === 0 ? (
        <View testID="tracks-empty" style={{ gap: theme.space(2) }}>
          <EmptyState icon="track" title={t('empty.title')} message={t('empty.message')} />
          <Button label={t('create')} icon="plus" block onPress={create} testID="tracks-create" />
          <Button
            label={t('empty.rideAction')}
            variant="ghost"
            icon="play"
            block
            onPress={() => start()}
            testID="tracks-empty-ride"
          />
        </View>
      ) : null}

      <View style={{ gap: theme.space(2) }}>
        {tracks.map((tr, i) => {
          const rec = data?.records.find((r) => r.trackId === tr.id);
          return (
            <FadeInItem key={tr.id} index={i}>
              <ListItem
                title={tr.name}
                subtitle={[
                  tr.lengthM ? distance(tr.lengthM, settings.units) : null,
                  t('sectors', { count: tr.splits.length + 1 }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                value={rec ? lap(rec.timeMs) : undefined}
                right={
                  tr.outline && tr.outline.length > 2 ? (
                    <TraceThumbnail points={tr.outline} width={48} height={36} closed />
                  ) : undefined
                }
                chevron
                onPress={() => router.push(`/track/${tr.id}`)}
                testID={`tracks-item-${tr.id}`}
              />
            </FadeInItem>
          );
        })}
      </View>
      {tracks.length > 0 ? (
        <Text variant="caption" color="textDim">
          {t('createHint')}
        </Text>
      ) : null}
      {sheet}
    </Screen>
  );
}
