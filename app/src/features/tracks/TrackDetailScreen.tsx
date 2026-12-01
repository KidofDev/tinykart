/** Track detail: map with lines, record, progression over time, sessions. */
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import {
  ActivityCard,
  Card,
  EmptyState,
  ListItem,
  Metric,
  Screen,
  SectionHeader,
  Text,
  useTheme,
} from '@/design';
import { ProgressChart } from '@/features/charts/Charts';
import { TrackCommunity } from '@/features/community/TrackCommunity';
import { distance, lap, shortDate } from '@/features/common/format';
import { useFocusData, useServices, useSettings } from '@/features/common/hooks';
import { LoadError } from '@/features/common/LoadError';
import { useHidden, useUndoableDelete } from '@/features/common/pendingDeletes';
import { DetailSkeleton } from '@/features/common/Skeletons';
import { gateLine } from '@/features/map/geo';
import { TrackMap } from '@/features/map/TrackMap';

export function TrackDetailScreen({ id }: { id: string }) {
  const { t, i18n } = useTranslation(['tracks', 'sessions', 'analysis']);
  const theme = useTheme();
  const s = useServices();
  const [settings] = useSettings();
  const undoableDelete = useUndoableDelete();
  const sessionHidden = useHidden('session');
  const { data, loading, error, reload } = useFocusData(async () => {
    const [track, sessions] = await Promise.all([
      s.repos.tracks.get(id),
      s.repos.sessions.list({ trackId: id }),
    ]);
    return { track, sessions };
  }, id);

  const track = data?.track ?? null;
  if (!track) {
    if (loading) return <DetailSkeleton testID="track-detail-skeleton" />;
    return (
      <Screen>
        {error ? (
          <LoadError onRetry={reload} />
        ) : (
          <EmptyState icon="warning" title={t('notFound')} />
        )}
      </Screen>
    );
  }
  const sessions = (data?.sessions ?? []).filter((x) => !sessionHidden(x.id));
  const timed = sessions
    .filter((x) => x.bestLapMs != null)
    .sort((a, b) => a.startedAt - b.startedAt);
  const record = timed.reduce<(typeof timed)[number] | null>(
    (m, x) => (!m || x.bestLapMs! < m.bestLapMs! ? x : m),
    null,
  );

  /** No confirmation: the track disappears, a toast offers "Undo" for 5 s. */
  const remove = () => {
    undoableDelete({
      kind: 'track',
      id,
      message: t('delete.done', { name: track.name }),
      commit: () => s.repos.tracks.remove(id),
    });
    router.back();
  };

  return (
    <Screen scroll contentStyle={{ gap: theme.space(4) }} testID="track-detail-screen">
      <Text variant="title" accessibilityRole="header">
        {track.name}
      </Text>
      <TrackMap
        lines={[
          ...(track.outline && track.outline.length > 1
            ? [{ points: track.outline, color: theme.colors.accent, width: 4 }]
            : []),
          gateLine(track.start, theme.colors.text, 4),
          ...track.splits.map((g, i) =>
            gateLine(g, theme.colors.sectors[(i + 1) % theme.colors.sectors.length]!),
          ),
        ]}
        label={t('mapA11y', { name: track.name })}
        testID="track-map"
      />
      <Text variant="caption" color="textDim" align="center" testID="track-facts">
        {[
          distance(track.lengthM, settings.units, i18n.language),
          t('sectors', { count: track.splits.length + 1 }),
        ].join(' · ')}
      </Text>
      <View style={{ flexDirection: 'row', gap: theme.space(2) }}>
        <Card style={{ flex: 1 }}>
          <Metric
            label={t('record')}
            value={lap(record?.bestLapMs ?? null, 3)}
            color="personalBest"
            size="L"
            testID="track-record"
          />
        </Card>
        <Card style={{ flex: 1 }}>
          <Metric label={t('sessionsCount')} value={String(sessions.length)} size="L" />
        </Card>
      </View>

      <Card>
        <View style={{ gap: theme.space(2) }}>
          <Text variant="label" color="textDim">
            {t('analysis:progress.title')}
          </Text>
          {timed.length >= 2 ? (
            <>
              <ProgressChart
                values={timed.map((x) => x.bestLapMs!)}
                label={t('analysis:progress.a11y')}
                testID="track-progress-chart"
              />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="caption" color="textDim">
                  {shortDate(timed[0]!.startedAt, i18n.language)}
                </Text>
                <Text variant="caption" color="textDim">
                  {shortDate(timed[timed.length - 1]!.startedAt, i18n.language)}
                </Text>
              </View>
            </>
          ) : (
            <Text color="textDim">{t('progressNeedTwo')}</Text>
          )}
        </View>
      </Card>

      <TrackCommunity track={track} onChanged={reload} />
      <SectionHeader title={t('sessionsTitle')} />
      {sessions.map((se) => (
        <ActivityCard
          key={se.id}
          title={se.name ?? track.name}
          date={se.startedAt}
          trace={track.outline ?? undefined}
          personalBest={record?.id === se.id}
          metrics={[
            {
              label: t('sessions:metrics.bestLap'),
              value: lap(se.bestLapMs),
              highlight: record?.id === se.id,
            },
            { label: t('sessions:metrics.laps'), value: String(se.lapCount) },
            { label: t('sessions:metrics.theoretical'), value: lap(se.theoreticalBestMs) },
          ]}
          onPress={() => router.push(`/session/${se.id}`)}
          testID={`track-session-${se.id}`}
        />
      ))}

      <ListItem
        title={t('edit')}
        icon="edit"
        chevron
        onPress={() => router.push({ pathname: '/track/edit', params: { id } })}
        testID="track-edit"
      />
      <ListItem
        title={t('delete.action')}
        icon="trash"
        destructive
        onPress={remove}
        testID="track-delete"
      />
    </Screen>
  );
}
