/** Activity feed: records first, track filters, one card per session (trace + 3 key figures). */
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import {
  ActivityCard,
  Button,
  Card,
  Chip,
  EmptyState,
  FadeInItem,
  Icon,
  IconButton,
  Screen,
  SectionHeader,
  Text,
  useTheme,
} from '@/design';
import { lap, score } from '@/features/common/format';
import { useFocusData, useServices } from '@/features/common/hooks';
import { LoadError } from '@/features/common/LoadError';
import { useHidden } from '@/features/common/pendingDeletes';
import { ListSkeleton } from '@/features/common/Skeletons';
import { Tip, TIP_IDS } from '@/features/common/Tip';
import { useStartSession } from '@/features/common/useStartSession';

import { useImportFile } from './useImportFile';

export function SessionsScreen() {
  const { t } = useTranslation(['sessions', 'tips']);
  const theme = useTheme();
  const s = useServices();
  const [trackId, setTrackId] = useState<string | null>(null);
  const importFile = useImportFile();
  const { start, sheet } = useStartSession();
  const sessionHidden = useHidden('session');
  const trackHidden = useHidden('track');

  const { data, loading, error, reload, refreshing, refresh } = useFocusData(async () => {
    const [sessions, tracks, records] = await Promise.all([
      s.repos.sessions.list(trackId ? { trackId } : {}),
      s.repos.tracks.list(),
      s.repos.sessions.records(),
    ]);
    return { sessions, tracks, records };
  }, trackId ?? '');

  const tracks = (data?.tracks ?? []).filter((x) => !trackHidden(x.id));
  const sessions = (data?.sessions ?? []).filter((x) => !sessionHidden(x.id));
  const records = (data?.records ?? []).filter(
    (r) => !sessionHidden(r.sessionId) && !trackHidden(r.trackId),
  );
  const trackName = (id: string | null) =>
    (id && tracks.find((x) => x.id === id)?.name) || t('noTrack');
  const recordIds = new Set(records.map((r) => r.sessionId));
  const doImport = () => void importFile().then((ok) => ok && reload());

  return (
    <Screen
      scroll
      testID="sessions-screen"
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
        <IconButton
          icon="import"
          variant="tonal"
          accessibilityLabel={t('import.title')}
          onPress={doImport}
          testID="sessions-import"
        />
      </View>

      {!data && loading ? <ListSkeleton count={3} testID="sessions-skeleton" /> : null}
      {!data && error ? <LoadError onRetry={reload} /> : null}

      {records.length > 0 ? (
        <>
          <SectionHeader title={t('records.title')} />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: theme.space(3) }}
          >
            {records.map((r) => (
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
        <View style={{ gap: theme.space(2) }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: theme.space(2) }}
            testID="sessions-filters"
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
          {tracks.length > 1 ? (
            <Tip id={TIP_IDS.sessionsFilters} text={t('tips:sessionsFilters')} placement="below" />
          ) : null}
        </View>
      ) : null}

      {data && sessions.length === 0 ? (
        trackId ? (
          <EmptyState
            icon="chrono"
            title={t('empty.filteredTitle')}
            message={t('empty.filteredMessage')}
            action={{ label: t('empty.showAll'), onPress: () => setTrackId(null) }}
          />
        ) : (
          <View testID="sessions-empty">
            <EmptyState
              icon="chrono"
              title={t('empty.title')}
              message={t('empty.message')}
              action={{ label: t('empty.action'), onPress: () => start() }}
            />
            <Button
              label={t('empty.simulator')}
              variant="ghost"
              icon="play"
              block
              onPress={() => router.push('/simulator')}
              testID="sessions-empty-simulator"
            />
            <Button
              label={t('import.title')}
              variant="ghost"
              icon="import"
              block
              onPress={doImport}
              testID="sessions-empty-import"
            />
          </View>
        )
      ) : null}

      {sessions.map((se, i) => {
        const tr = se.trackId ? tracks.find((x) => x.id === se.trackId) : undefined;
        return (
          <FadeInItem key={se.id} index={i}>
            <ActivityCard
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
                  value: score(se.consistency),
                },
              ]}
              onPress={() => router.push(`/session/${se.id}`)}
              testID={`sessions-card-${se.id}`}
            />
          </FadeInItem>
        );
      })}
      {sheet}
    </Screen>
  );
}
