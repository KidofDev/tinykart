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
  Badge,
  Button,
  Card,
  DeltaBadge,
  EmptyState,
  ListItem,
  Screen,
  SegmentedGauge,
  Text,
  spokenNumber,
  useTheme,
} from '@/design';
import { formatLocaleNumber, lap, score, speedUnitKey, speedValue } from '@/features/common/format';
import { useFocusData, useServices, useSettings } from '@/features/common/hooks';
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
  const [settings] = useSettings();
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
        variant="secondary"
        block
        onPress={() => leave('/')}
        testID="summary-done"
      />
    </View>
  );

  const record = insights.isRecord && insights.bestLap;
  const topSpeed = speedValue(Math.max(0, ...session.laps.map((l) => l.maxSpeed)), settings.units);
  const worst = insights.worstSector;
  return (
    <Screen scroll footer={footer} contentStyle={{ gap: theme.space(3) }} testID="summary-screen">
      <Text variant="title" accessibilityRole="header">
        {track?.name ?? t('noTrack')}
      </Text>
      {/* hero: the best lap, framed in the best-lap colour when it is a record */}
      <Card
        style={[
          { gap: theme.space(2) },
          record ? { borderColor: theme.colors.personalBest } : null,
        ]}
        testID="summary-hero"
      >
        {record ? (
          <View testID="summary-record">
            <Badge tone="best" label={t('summary.record')} />
          </View>
        ) : null}
        <Stat
          label={t('metrics.bestLap')}
          value={insights.bestLap?.timeMs ?? null}
          format={(n) => lap(n)}
          variant="numericL"
          testID="summary-best-lap"
        />
        <View testID="summary-progression" style={{ gap: theme.space(1) }}>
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
              <Text color="textDim" variant="caption" style={{ flexShrink: 1 }}>
                {t('summary.vsPrevious', { time: lap(insights.previousBestMs) })}
              </Text>
            </View>
          ) : (
            <>
              <Text variant="label" color="textDim">
                {t('summary.progression')}
              </Text>
              <Text color="textDim">{t('summary.firstOnTrack')}</Text>
            </>
          )}
        </View>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(2) }}>
        {[
          <Stat
            key="theo"
            label={t('metrics.theoretical')}
            value={insights.theoreticalMs}
            format={(n) => lap(n)}
            testID="summary-theoretical"
          />,
          <Stat
            key="cons"
            label={t('metrics.consistency')}
            value={insights.consistency}
            format={(n) => score(n)}
            unit="/100"
            testID="summary-consistency"
          />,
          <Stat
            key="top"
            label={t('metrics.topSpeed')}
            value={topSpeed}
            format={(n) => (Number.isFinite(n) ? String(Math.round(n)) : '—')}
            unit={t(speedUnitKey(settings.units))}
            testID="summary-top-speed"
          />,
          <Stat
            key="laps"
            label={t('metrics.laps')}
            value={insights.validLaps}
            format={(n) => (Number.isFinite(n) ? `${Math.round(n)}/${total}` : `0/${total}`)}
            testID="summary-laps"
          />,
        ].map((stat) => (
          <Card key={stat.key} style={{ flexBasis: '47%', flexGrow: 1 }}>
            {stat}
          </Card>
        ))}
      </View>

      <Card style={{ gap: theme.space(2) }} testID="summary-coach">
        <Text variant="label" color="textDim">
          {t('summary.coach')}
        </Text>
        <Text>
          {worst
            ? t('summary.worstSector', {
                n: worst.sectorIndex + 1,
                loss: formatLocaleNumber(worst.avgLossMs / 1000, 2, i18n.language),
              })
            : t('summary.noCoach')}
        </Text>
        {worst ? (
          <SegmentedGauge
            deltaMs={worst.avgLossMs}
            stretch
            height={10}
            accessibilityLabel={t('summary.coach')}
            valueText={`+${formatLocaleNumber(worst.avgLossMs / 1000, 2, i18n.language)} s`}
            animateIn
          />
        ) : null}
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
