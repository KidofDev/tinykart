/** Activity feed: records first, track filters, one card per session (trace + 3 key figures). */
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import {
  ActivityCard,
  Card,
  Chip,
  EmptyState,
  Icon,
  ListItem,
  Screen,
  SectionHeader,
  Text,
  useTheme,
} from '@/design';
import { lap } from '@/features/common/format';
import { useFocusData, useServices } from '@/features/common/hooks';

import { useImportFile } from './useImportFile';

export function SessionsScreen() {
  const { t } = useTranslation('sessions');
  const theme = useTheme();
  const s = useServices();
  const [trackId, setTrackId] = useState<string | null>(null);
  const importFile = useImportFile();

  const { data, loading, reload } = useFocusData(async () => {
    const [sessions, tracks, records] = await Promise.all([
      s.repos.sessions.list(trackId ? { trackId } : {}),
      s.repos.tracks.list(),
      s.repos.sessions.records(),
    ]);
    return { sessions, tracks, records };
  }, trackId ?? '');

  const tracks = data?.tracks ?? [];
  const trackName = (id: string | null) =>
    (id && tracks.find((x) => x.id === id)?.name) || t('noTrack');
  const recordIds = new Set((data?.records ?? []).map((r) => r.sessionId));

  return (
    <Screen scroll testID="sessions-screen">
      <Text variant="display" accessibilityRole="header">
        {t('title')}
      </Text>

      {data && data.records.length > 0 ? (
        <>
          <SectionHeader title={t('records.title')} />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: theme.space(3) }}
          >
            {data.records.map((r) => (
              <Card
                key={r.trackId}
                onPress={() => router.push(`/session/${r.sessionId}`)}
                accessibilityLabel={t('records.a11y', {
                  track: trackName(r.trackId),
                  time: lap(r.timeMs, 3),
                })}
                style={{ minWidth: 160 }}
                testID={`sessions-record-${r.trackId}`}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(2) }}>
                  <Icon name="trophy" color="personalBest" size={18} />
                  <Text variant="label" color="textDim" numberOfLines={1}>
                    {trackName(r.trackId)}
                  </Text>
                </View>
                <Text variant="numericM" color="personalBest" tabular>
                  {lap(r.timeMs, 3)}
                </Text>
              </Card>
            ))}
          </ScrollView>
        </>
      ) : null}

      {tracks.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.space(2) }}
        >
          <Chip
            label={t('filters.all')}
            selected={trackId == null}
            onPress={() => setTrackId(null)}
            testID="sessions-filter-all"
          />
          {tracks.map((tr) => (
            <Chip
              key={tr.id}
              label={tr.name}
              selected={trackId === tr.id}
              onPress={() => setTrackId(tr.id)}
              testID={`sessions-filter-${tr.id}`}
            />
          ))}
        </ScrollView>
      ) : null}

      {data && data.sessions.length === 0 && !loading ? (
        <EmptyState
          icon="chrono"
          title={t('empty.title')}
          message={t('empty.message')}
          action={{ label: t('empty.action'), onPress: () => router.push('/') }}
        />
      ) : null}

      {(data?.sessions ?? []).map((se) => {
        const tr = se.trackId ? tracks.find((x) => x.id === se.trackId) : undefined;
        return (
          <ActivityCard
            key={se.id}
            title={se.name ?? tr?.name ?? t('noTrack')}
            subtitle={se.name ? tr?.name : undefined}
            date={se.startedAt}
            trace={tr?.outline ?? undefined}
            personalBest={recordIds.has(se.id)}
            metrics={[
              {
                label: t('metrics.bestLap'),
                value: lap(se.bestLapMs),
                highlight: recordIds.has(se.id),
              },
              { label: t('metrics.laps'), value: String(se.lapCount) },
              {
                label: t('metrics.consistency'),
                value: se.consistency == null ? '--' : String(Math.round(se.consistency)),
              },
            ]}
            onPress={() => router.push(`/session/${se.id}`)}
            testID={`sessions-card-${se.id}`}
          />
        );
      })}

      <ListItem
        title={t('import.title')}
        subtitle={t('import.hint')}
        icon="import"
        onPress={() => void importFile().then((ok) => ok && reload())}
        testID="sessions-import"
      />
    </Screen>
  );
}
