/**
 * End of session: rolling summary figures on top, progression and coach, optional setup notes
 * folded away ("Add setup notes", saved automatically), and two exits pinned at the bottom:
 * "See the analysis" (main) and "Done".
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { SetupNotes } from '@chrono/timing-core';

import {
  AnimatedNumber,
  Button,
  Card,
  DeltaBadge,
  EmptyState,
  Icon,
  ListItem,
  Screen,
  Text,
  spokenNumber,
  useTheme,
} from '@/design';
import { formatLocaleNumber, lap, score } from '@/features/common/format';
import { useFocusData, useServices } from '@/features/common/hooks';
import { LoadError } from '@/features/common/LoadError';
import { DetailSkeleton } from '@/features/common/Skeletons';

import { computeInsights } from './analysis';
import { SetupForm } from './SetupForm';

/** Delay after the last edit before the setup notes are written. */
export const SETUP_AUTOSAVE_MS = 700;

type NumericVariant = 'numericXL' | 'numericL' | 'numericM' | 'numericS';

/** One rolling figure; the accessible label carries the final value (screen readers, e2e). */
function Stat({
  label,
  value,
  format,
  unit,
  variant = 'numericM',
  testID,
}: {
  label: string;
  value: number | null;
  format: (n: number) => string;
  unit?: string;
  variant?: NumericVariant;
  testID?: string;
}) {
  const theme = useTheme();
  const text = value == null ? format(NaN) : format(value);
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${spokenNumber(text)}${unit ? ` ${unit}` : ''}`}
      testID={testID}
      style={{ flex: 1, minWidth: 0, gap: theme.space(0.5) }}
    >
      <Text variant="label" color="textDim" numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space(1) }}>
        <AnimatedNumber value={value} format={format} variant={variant} />
        {unit ? (
          <Text variant="caption" color="textDim">
            {unit}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function SummaryScreen({ id }: { id: string }) {
  const { t, i18n } = useTranslation('sessions');
  const theme = useTheme();
  const s = useServices();
  const [setupOpen, setSetupOpen] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  /** last edited notes: the form keeps them when it is folded and unfolded */
  const [draft, setDraft] = useState<SetupNotes | null>(null);
  const pendingSetup = useRef<SetupNotes | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data, loading, error, reload } = useFocusData(async () => {
    const session = await s.repos.sessions.get(id);
    if (!session) return null;
    const [history, karts, track] = await Promise.all([
      session.trackId ? s.repos.sessions.list({ trackId: session.trackId }) : Promise.resolve([]),
      s.repos.karts.list(),
      session.trackId ? s.repos.tracks.get(session.trackId) : Promise.resolve(null),
    ]);
    return { session, karts, track, insights: computeInsights(session, history) };
  }, id);

  /** Writes the pending setup notes now (after the debounce, or before leaving). */
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const st = pendingSetup.current;
    if (!st) return;
    pendingSetup.current = null;
    setSaveState('saving');
    try {
      await s.repos.sessions.updateSetup(id, st);
      setSaveState('saved');
    } catch {
      setSaveState('idle');
    }
  }, [id, s]);

  const onSetupChange = (st: SetupNotes) => {
    pendingSetup.current = st;
    setDraft(st);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SETUP_AUTOSAVE_MS);
  };

  // leaving by the header back button: nothing typed is lost
  useEffect(
    () => () => {
      void flush();
    },
    [flush],
  );

  const leave = (to: string) => void flush().then(() => router.replace(to));

  if (!data) {
    if (loading) return <DetailSkeleton testID="summary-skeleton" />;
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
  const { session, insights, karts, track } = data;
  const total = session.laps.length;

  const footer = (
    <View style={{ gap: theme.space(2) }}>
      <Button
        label={t('summary.openAnalysis')}
        icon="chart"
        size="lg"
        block
        onPress={() => leave(`/session/${id}`)}
        testID="summary-open-analysis"
      />
      <Button
        label={t('summary.done')}
        variant="ghost"
        block
        onPress={() => leave('/')}
        testID="summary-done"
      />
    </View>
  );

  return (
    <Screen scroll footer={footer} contentStyle={{ gap: theme.space(4) }} testID="summary-screen">
      <Text variant="title" accessibilityRole="header">
        {track?.name ?? t('noTrack')}
      </Text>
      <Card style={{ gap: theme.space(4) }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: theme.space(3) }}>
          <Stat
            label={t('metrics.bestLap')}
            value={insights.bestLap?.timeMs ?? null}
            format={(n) => lap(n)}
            variant="numericXL"
            testID="summary-best-lap"
          />
          {insights.isRecord && insights.bestLap ? (
            <Icon
              name="trophy"
              color="personalBest"
              size={32}
              accessibilityLabel={t('summary.record')}
            />
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', gap: theme.space(3) }}>
          <Stat
            label={t('metrics.theoretical')}
            value={insights.theoreticalMs}
            format={(n) => lap(n)}
            testID="summary-theoretical"
          />
          <Stat
            label={t('metrics.consistency')}
            value={insights.consistency}
            format={(n) => score(n)}
            unit="/100"
            testID="summary-consistency"
          />
          <Stat
            label={t('metrics.laps')}
            value={insights.validLaps}
            format={(n) => (Number.isFinite(n) ? `${Math.round(n)}/${total}` : `0/${total}`)}
            testID="summary-laps"
          />
        </View>
        {insights.isRecord && insights.bestLap ? (
          <Text color="personalBest" variant="bodyStrong" testID="summary-record">
            {t('summary.record')}
          </Text>
        ) : null}
      </Card>

      <Card style={{ gap: theme.space(2) }} testID="summary-progression">
        <Text variant="label" color="textDim">
          {t('summary.progression')}
        </Text>
        {insights.progressionMs != null ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: theme.space(2),
            }}
          >
            <DeltaBadge deltaMs={insights.progressionMs} />
            <Text color="textDim" style={{ flexShrink: 1 }}>
              {t('summary.vsPrevious', { time: lap(insights.previousBestMs) })}
            </Text>
          </View>
        ) : (
          <Text color="textDim">{t('summary.firstOnTrack')}</Text>
        )}
      </Card>

      <Card style={{ gap: theme.space(2) }} testID="summary-coach">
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

      <Card padding={0}>
        <ListItem
          title={setupOpen ? t('summary.setupTitle') : t('summary.addSetup')}
          subtitle={
            saveState === 'saving'
              ? t('summary.setupSaving')
              : saveState === 'saved'
                ? t('summary.setupSaved')
                : t('summary.setupHint')
          }
          icon={setupOpen ? 'chevronUp' : 'tyre'}
          onPress={() => setSetupOpen((o) => !o)}
          accessibilityHint={setupOpen ? t('summary.setupCollapse') : t('summary.setupExpand')}
          testID="summary-setup-toggle"
        />
      </Card>
      {setupOpen ? (
        <SetupForm initial={draft ?? session.setup} karts={karts} onChange={onSetupChange} />
      ) : null}
    </Screen>
  );
}
