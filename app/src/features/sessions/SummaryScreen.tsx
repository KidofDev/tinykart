/** End of session: automatic summary + quick setup notes. */
import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import {
  Button,
  Card,
  DeltaBadge,
  EmptyState,
  Metric,
  Screen,
  SectionHeader,
  Text,
  useTheme,
} from '@/design';
import { formatLocaleNumber, lap, score } from '@/features/common/format';
import { useFocusData, useServices } from '@/features/common/hooks';

import { computeInsights } from './analysis';
import { SetupForm } from './SetupForm';

export function SummaryScreen({ id }: { id: string }) {
  const { t, i18n } = useTranslation('sessions');
  const theme = useTheme();
  const s = useServices();
  const [saving, setSaving] = useState(false);

  const { data, loading } = useFocusData(async () => {
    const session = await s.repos.sessions.get(id);
    if (!session) return null;
    const [history, karts, track] = await Promise.all([
      session.trackId ? s.repos.sessions.list({ trackId: session.trackId }) : Promise.resolve([]),
      s.repos.karts.list(),
      session.trackId ? s.repos.tracks.get(session.trackId) : Promise.resolve(null),
    ]);
    return { session, karts, track, insights: computeInsights(session, history) };
  }, id);

  if (!data) {
    return <Screen>{loading ? null : <EmptyState icon="warning" title={t('notFound')} />}</Screen>;
  }
  const { session, insights, karts, track } = data;

  const saveSetup = async (setup: typeof session.setup) => {
    setSaving(true);
    try {
      await s.repos.sessions.updateSetup(id, setup);
      router.replace(`/session/${id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll testID="summary-screen">
      <Text variant="title" accessibilityRole="header">
        {track?.name ?? t('noTrack')}
      </Text>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(4) }}>
          <Metric
            label={t('metrics.bestLap')}
            value={lap(insights.bestLap?.timeMs ?? null)}
            size="L"
            color={insights.isRecord ? 'personalBest' : 'text'}
            testID="summary-best-lap"
          />
          <Metric
            label={t('metrics.theoretical')}
            value={lap(insights.theoreticalMs)}
            size="M"
            testID="summary-theoretical"
          />
          <Metric
            label={t('metrics.consistency')}
            value={score(insights.consistency)}
            unit="/100"
            size="M"
            testID="summary-consistency"
          />
          <Metric
            label={t('metrics.laps')}
            value={`${insights.validLaps}/${session.laps.length}`}
            size="M"
            testID="summary-laps"
          />
        </View>
        {insights.isRecord && insights.bestLap ? (
          <Text color="personalBest" variant="bodyStrong" testID="summary-record">
            {t('summary.record')}
          </Text>
        ) : null}
      </Card>

      <Card testID="summary-progression">
        <Text variant="label" color="textDim">
          {t('summary.progression')}
        </Text>
        {insights.progressionMs != null ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(2) }}>
            <DeltaBadge deltaMs={insights.progressionMs} />
            <Text color="textDim">
              {t('summary.vsPrevious', { time: lap(insights.previousBestMs) })}
            </Text>
          </View>
        ) : (
          <Text color="textDim">{t('summary.firstOnTrack')}</Text>
        )}
      </Card>

      <Card testID="summary-coach">
        <Text variant="label" color="textDim">
          {t('summary.coach')}
        </Text>
        <Text>
          {insights.worstSector
            ? t('summary.worstSector', {
                n: insights.worstSector.sectorIndex + 1,
                loss: formatLocaleNumber(insights.worstSector.avgLossMs / 1000, 2, i18n.language),
              })
            : t('summary.noCoach')}
        </Text>
      </Card>

      <SectionHeader title={t('setup.title')} />
      <SetupForm
        initial={session.setup}
        karts={karts}
        onSave={(st) => void saveSetup(st)}
        saving={saving}
        saveLabel={t('summary.saveAndOpen')}
      />
      <Button
        label={t('summary.done')}
        variant="ghost"
        block
        onPress={() => router.replace('/')}
        testID="summary-done"
      />
    </Screen>
  );
}
