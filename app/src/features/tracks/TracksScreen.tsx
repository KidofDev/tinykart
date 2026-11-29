/** Track library. */
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Button, EmptyState, ListItem, Screen, Text, TraceThumbnail, useTheme } from '@/design';
import { distance, lap } from '@/features/common/format';
import { useFocusData, useServices, useSettings } from '@/features/common/hooks';

export function TracksScreen() {
  const { t } = useTranslation('tracks');
  const theme = useTheme();
  const s = useServices();
  const [settings] = useSettings();
  const { data, loading } = useFocusData(async () => {
    const [tracks, records] = await Promise.all([
      s.repos.tracks.list(),
      s.repos.sessions.records(),
    ]);
    return { tracks, records };
  });

  const tracks = data?.tracks ?? [];
  return (
    <Screen scroll testID="tracks-screen">
      <Text variant="display" accessibilityRole="header">
        {t('title')}
      </Text>
      <Button
        label={t('create')}
        icon="plus"
        block
        onPress={() => router.push('/track/edit')}
        testID="tracks-create"
      />
      <Text variant="caption" color="textDim">
        {t('createHint')}
      </Text>
      {tracks.length === 0 && !loading ? (
        <EmptyState icon="track" title={t('empty.title')} message={t('empty.message')} />
      ) : null}
      <View style={{ gap: theme.space(2) }}>
        {tracks.map((tr) => {
          const rec = data?.records.find((r) => r.trackId === tr.id);
          return (
            <ListItem
              key={tr.id}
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
          );
        })}
      </View>
    </Screen>
  );
}
