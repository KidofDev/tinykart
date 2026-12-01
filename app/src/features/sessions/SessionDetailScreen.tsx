/**
 * Session detail: laps (best highlighted, coloured sectors), speed / distance chart,
 * speed-coloured map, friction circle, consistency, setup, rename / delete / share / export.
 */
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { Lap } from '@chrono/timing-core';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  formatDeltaMs,
  IconButton,
  LapRow,
  ListItem,
  Metric,
  Screen,
  SectionHeader,
  Segmented,
  Sheet,
  Text,
  useTheme,
  TextField,
} from '@/design';
import { FrictionCircle, LineChart } from '@/features/charts/Charts';
import { SpeedScaleLegend } from '@/features/charts/SpeedScaleLegend';
import {
  dateTime,
  formatLocaleNumber,
  lap,
  PLACEHOLDER,
  score,
  speedUnitKey,
  speedValue,
} from '@/features/common/format';
import { useServices, useSettings } from '@/features/common/hooks';
import { LoadError } from '@/features/common/LoadError';
import { useUndoableDelete } from '@/features/common/pendingDeletes';
import { DetailSkeleton } from '@/features/common/Skeletons';
import { Tip, TIP_IDS } from '@/features/common/Tip';
import { gateLine, speedRuns } from '@/features/map/geo';
import { TrackMap } from '@/features/map/TrackMap';
import { exportAndShare } from '@/features/share/actions';
import { ShareSheet } from '@/features/share/ShareSheet';
import type { ExportFormat } from '@/services/contracts';

import {
  bestValidLap,
  computeInsights,
  defaultComparePair,
  sectorTone,
  type SectorTone,
} from './analysis';
import { LapSwipe, stepLap } from './LapSwipe';
import { SetupForm } from './SetupForm';
import { lapAccelerations, useLapTrace, useSessionData } from './useSessionData';

const FORMATS: ExportFormat[] = ['csv', 'gpx', 'vbo', 'json'];

export function SessionDetailScreen({ id }: { id: string }) {
  const { t, i18n } = useTranslation(['sessions', 'analysis', 'tips', 'common']);
  const theme = useTheme();
  const s = useServices();
  const [settings] = useSettings();
  const { data, loading, error, reload } = useSessionData(id);
  const undoableDelete = useUndoableDelete();
  const [selectedN, setSelectedN] = useState<number | null>(null);
  const [sheet, setSheet] = useState<null | 'actions' | 'rename' | 'export' | 'share' | 'setup'>(
    null,
  );
  const [view, setView] = useState<'lap' | 'sectors' | 'map'>('lap');
  const [name, setName] = useState('');

  const session = data?.session ?? null;
  const laps = useMemo(() => session?.laps ?? [], [session]);
  const best = useMemo(() => bestValidLap(laps), [laps]);
  const selected: Lap | null = laps.find((l) => l.n === selectedN) ?? best ?? laps[0] ?? null;
  const trace = useLapTrace(data, selected);
  const accel = useMemo(() => lapAccelerations(data, selected, trace), [data, selected, trace]);
  const insights = useMemo(() => (session ? computeInsights(session, []) : null), [session]);

  if (!data || !session || !insights) {
    if (loading) return <DetailSkeleton testID="session-detail-skeleton" />;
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
  const track = data.track;
  const title = session.name ?? track?.name ?? t('noTrack');
  const toneColor = (tone: SectorTone) =>
    tone === 'best'
      ? theme.colors.personalBest
      : tone === 'good'
        ? theme.colors.faster
        : tone === 'slow'
          ? theme.colors.slower
          : theme.colors.textDim;
  const unitLabel = t(speedUnitKey(settings.units));
  const speedSeries = trace.map((p) => ({ x: p.d, y: speedValue(p.speed, settings.units) ?? 0 }));
  const runs = speedRuns(trace, theme.colors.speedScale);
  const gates = track ? [track.start, ...track.splits] : [];

  /** No confirmation: the session disappears, a toast offers "Undo" for 5 s. */
  const remove = () => {
    undoableDelete({
      kind: 'session',
      id,
      message: t('delete.done', { name: title }),
      commit: () => s.repos.sessions.remove(id),
    });
    router.back();
  };
  const step = (dir: -1 | 1) => setSelectedN(stepLap(laps, selected?.n ?? null, dir));
  const selIndex = selected ? laps.findIndex((l) => l.n === selected.n) : -1;

  const doExport = async (f: ExportFormat) => {
    setSheet(null);
    const res = await exportAndShare(s, id, f, t('export.dialogTitle'));
    if (!res.ok) Alert.alert(t('export.errorTitle'), t('export.error'));
  };

  const topSpeed = Math.max(0, ...laps.map((l) => l.maxSpeed));
  const compare = () => {
    const [a, b] = defaultComparePair(laps, best, selected);
    router.push({
      pathname: '/session/[id]/compare',
      params: { id, a: String(a), b: String(b) },
    });
  };

  return (
    <Screen scroll contentStyle={{ gap: theme.space(3) }} testID="session-detail-screen">
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space(2) }}>
        <View style={{ flex: 1, gap: theme.space(0.5) }}>
          <Text variant="title" accessibilityRole="header" testID="session-title" numberOfLines={2}>
            {title}
          </Text>
          <Text variant="caption" color="textDim">
            {dateTime(session.startedAt, i18n.language)} · {t(`source.${session.source}`)} ·{' '}
            {t('metrics.lapCount', { count: laps.length })}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: theme.space(2) }} testID="session-actions">
          <IconButton
            icon="share"
            variant="tonal"
            accessibilityLabel={t('actions.share')}
            onPress={() => setSheet('share')}
            testID="session-share"
          />
          <IconButton
            icon="more"
            variant="tonal"
            accessibilityLabel={t('actions.title')}
            onPress={() => setSheet('actions')}
            testID="session-more"
          />
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: theme.space(2) }}>
        <Card style={{ flex: 1, gap: theme.space(1) }}>
          <Metric
            label={t('metrics.bestLap')}
            value={lap(best?.timeMs ?? null, 3)}
            size="M"
            testID="session-best-lap"
          />
          {insights.isRecord ? (
            <Badge tone="best" label={t('common:activity.personalBest')} />
          ) : null}
        </Card>
        <Card style={{ flexBasis: '38%', gap: theme.space(1) }}>
          <Metric
            label={t('metrics.topSpeed')}
            value={String(Math.round(speedValue(topSpeed, settings.units) ?? 0))}
            unit={unitLabel}
            size="M"
            testID="session-top-speed"
          />
        </Card>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(2) }}>
        <Card style={{ flexBasis: '47%', flexGrow: 1 }}>
          <Metric
            label={t('metrics.theoretical')}
            value={lap(insights.theoreticalMs, 3)}
            size="M"
            testID="session-theoretical"
          />
        </Card>
        <Card style={{ flexBasis: '47%', flexGrow: 1 }}>
          <Metric
            label={t('metrics.consistency')}
            value={score(insights.consistency)}
            unit="/100"
            size="M"
            testID="session-consistency"
          />
        </Card>
        <Card style={{ flexBasis: '47%', flexGrow: 1 }}>
          <Metric
            label={t('metrics.laps')}
            value={String(laps.length)}
            size="M"
            testID="session-laps"
          />
        </Card>
      </View>

      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'lap', label: t('views.lap') },
          { value: 'sectors', label: t('views.sectors') },
          { value: 'map', label: t('views.map') },
        ]}
        accessibilityLabel={t('views.title')}
        testID="session-view"
      />

      {view === 'lap' ? (
        <>
          {selected ? (
            <LapSwipe onStep={step}>
              <Card style={{ gap: theme.space(2) }} testID="session-analysis">
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(2) }}>
                  <IconButton
                    icon="chevronLeft"
                    variant="tonal"
                    accessibilityLabel={t('laps.previous')}
                    disabled={selIndex <= 0}
                    onPress={() => step(-1)}
                    testID="session-lap-prev"
                  />
                  <View
                    style={{ flex: 1, alignItems: 'center' }}
                    accessibilityLiveRegion="polite"
                    testID="session-lap-current"
                  >
                    <Text variant="label" color="textDim">
                      {t('laps.lapN', { n: selected.n })}
                    </Text>
                    <Text
                      variant="numericS"
                      tabular
                      color={best?.n === selected.n ? 'personalBest' : 'text'}
                    >
                      {lap(selected.timeMs, 3)}
                    </Text>
                  </View>
                  <IconButton
                    icon="chevronRight"
                    variant="tonal"
                    accessibilityLabel={t('laps.next')}
                    disabled={selIndex >= laps.length - 1}
                    onPress={() => step(1)}
                    testID="session-lap-next"
                  />
                </View>
                {trace.length > 1 ? (
                  <LineChart
                    series={[
                      {
                        points: speedSeries,
                        color: theme.colors.accent,
                        speedScale: theme.colors.speedScale,
                      },
                    ]}
                    label={t('analysis:speed.a11y', { n: selected.n })}
                    minLabel={(v) => `${Math.round(v)} ${unitLabel}`}
                    maxLabel={(v) => `${Math.round(v)} ${unitLabel}`}
                    height={110}
                    testID="session-speed-chart"
                  />
                ) : (
                  <Text color="textDim">{t('laps.noTrace')}</Text>
                )}
              </Card>
            </LapSwipe>
          ) : null}
          {laps.length > 1 ? (
            <Tip id={TIP_IDS.sessionLap} text={t('tips:sessionLap')} placement="below" />
          ) : null}

          <SectionHeader
            title={t('laps.title')}
            action={
              laps.length >= 2
                ? { label: t('compare.action'), testID: 'session-compare', onPress: compare }
                : undefined
            }
          />
          {laps.length === 0 ? <Text color="textDim">{t('laps.none')}</Text> : null}
          <Card padding={0} style={{ overflow: 'hidden' }}>
            {laps.map((l) => {
              const isBest = best?.n === l.n;
              return (
                <LapRow
                  key={l.n}
                  n={l.n}
                  time={lap(l.timeMs, 3)}
                  best={isBest}
                  selected={selected?.n === l.n}
                  invalid={!l.valid}
                  invalidLabel={t('laps.invalidShort')}
                  deltaMs={best && !isBest && l.valid ? l.timeMs - best.timeMs : undefined}
                  onPress={() => setSelectedN(l.n)}
                  accessibilityLabel={t('laps.a11y', {
                    n: l.n,
                    time: lap(l.timeMs, 3),
                    status: isBest ? t('laps.best') : l.valid ? '' : t('laps.invalid'),
                  })}
                  testID={`session-lap-${l.n}`}
                />
              );
            })}
          </Card>

          <SectionHeader
            title={t('setup.title')}
            action={{ label: t('setup.edit'), onPress: () => setSheet('setup') }}
          />
          <SetupSummary session={session} karts={data.karts} />
        </>
      ) : null}

      {view === 'sectors' ? (
        <>
          <Card style={{ gap: theme.space(3) }}>
            <Text variant="label" color="textDim">
              {t('analysis:grip.title')}
            </Text>
            {accel.length > 0 ? (
              <FrictionCircle
                points={accel}
                label={t('analysis:grip.a11y')}
                testID="session-friction-circle"
              />
            ) : (
              <Text color="textDim">{t('analysis:grip.none')}</Text>
            )}
            <Text variant="caption" color="textDim">
              {data.imu.length ? t('analysis:grip.sourceImu') : t('analysis:grip.sourceGps')}
            </Text>
          </Card>
          <Card style={{ gap: theme.space(2) }} testID="session-sectors">
            <Text variant="label" color="textDim">
              {t('views.sectorList', { n: selected?.n ?? 0 })}
            </Text>
            {selected && selected.sectorMs.length > 0 ? (
              selected.sectorMs.map((ms, k) => {
                const bestMs = insights.bestSectorsMs[k] ?? null;
                const tone = sectorTone(ms, bestMs);
                const delta = bestMs == null || ms == null ? null : ms - bestMs;
                return (
                  <View
                    key={k}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(3) }}
                  >
                    <View
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: theme.radius.xs,
                        backgroundColor: theme.colors.sectors[k % theme.colors.sectors.length],
                      }}
                    />
                    <Text variant="label" color="textDim" style={{ width: 28 }}>
                      {`S${k + 1}`}
                    </Text>
                    <Text variant="numericS" tabular style={{ flex: 1 }}>
                      {lap(ms)}
                    </Text>
                    {delta != null ? (
                      <Text variant="numericS" tabular style={{ color: toneColor(tone) }}>
                        {`${delta === 0 ? '' : delta < 0 ? '▲ ' : '▼ '}${formatDeltaMs(delta)}`}
                      </Text>
                    ) : null}
                  </View>
                );
              })
            ) : (
              <Text color="textDim">{t('views.noSectors')}</Text>
            )}
          </Card>
        </>
      ) : null}

      {view === 'map' ? (
        selected && trace.length > 1 ? (
          <Card style={{ gap: theme.space(2) }}>
            <Text variant="label" color="textDim">
              {t('analysis:map.title')}
            </Text>
            <TrackMap
              lines={[
                ...runs.map((r) => ({ points: r.points, color: r.color })),
                ...gates.map((g, i) =>
                  gateLine(
                    g,
                    i === 0
                      ? theme.colors.text
                      : theme.colors.sectors[i % theme.colors.sectors.length]!,
                  ),
                ),
              ]}
              fitPoints={trace}
              label={t('analysis:map.a11y')}
              testID="session-map"
            />
            {speedSeries.length > 1 ? (
              <SpeedScaleLegend
                scale={theme.colors.speedScale}
                minText={`${Math.round(Math.min(...speedSeries.map((q) => q.y)))} ${unitLabel}`}
                maxText={`${Math.round(Math.max(...speedSeries.map((q) => q.y)))} ${unitLabel}`}
                testID="session-map-legend"
              />
            ) : null}
          </Card>
        ) : (
          <Text color="textDim">{t('laps.noTrace')}</Text>
        )
      ) : null}

      <Sheet
        visible={sheet === 'actions'}
        onClose={() => setSheet(null)}
        title={t('actions.title')}
      >
        <View style={{ gap: theme.space(1) }}>
          <ListItem
            title={t('actions.export')}
            icon="export"
            chevron
            onPress={() => setSheet('export')}
            testID="session-export"
          />
          <ListItem
            title={t('actions.rename')}
            icon="edit"
            chevron
            onPress={() => {
              setName(session.name ?? '');
              setSheet('rename');
            }}
            testID="session-rename"
          />
          {track ? (
            <ListItem
              title={t('actions.openTrack')}
              icon="map"
              chevron
              onPress={() => {
                setSheet(null);
                router.push(`/track/${track.id}`);
              }}
              testID="session-open-track"
            />
          ) : (
            <ListItem
              title={t('actions.createTrack')}
              icon="flag"
              chevron
              onPress={() => {
                setSheet(null);
                router.push({ pathname: '/track/edit', params: { sessionId: id } });
              }}
              testID="session-create-track"
            />
          )}
          <ListItem
            title={t('actions.delete')}
            icon="trash"
            destructive
            onPress={remove}
            testID="session-delete"
          />
        </View>
      </Sheet>

      <Sheet
        visible={sheet === 'rename'}
        onClose={() => setSheet(null)}
        title={t('actions.rename')}
      >
        <View style={{ gap: theme.space(3) }}>
          <TextField
            label={t('rename.label')}
            value={name}
            onChangeText={setName}
            testID="session-rename-input"
          />
          <Button
            label={t('rename.save')}
            block
            onPress={() => {
              void s.repos.sessions.rename(id, name.trim()).then(() => {
                setSheet(null);
                reload();
              });
            }}
            testID="session-rename-save"
          />
        </View>
      </Sheet>

      <Sheet
        visible={sheet === 'export'}
        onClose={() => setSheet(null)}
        title={t('actions.export')}
      >
        <View style={{ gap: theme.space(1) }}>
          {FORMATS.map((f) => (
            <ListItem
              key={f}
              title={t(`export.${f}`)}
              subtitle={t(`export.${f}Hint`)}
              icon="export"
              onPress={() => void doExport(f)}
              testID={`session-export-${f}`}
            />
          ))}
        </View>
      </Sheet>

      <Sheet visible={sheet === 'setup'} onClose={() => setSheet(null)} title={t('setup.title')}>
        <SetupForm
          initial={session.setup}
          karts={data.karts}
          onSave={(st) => {
            void s.repos.sessions.updateSetup(id, st).then(() => {
              setSheet(null);
              reload();
            });
          }}
        />
      </Sheet>

      <ShareSheet
        visible={sheet === 'share'}
        onClose={() => setSheet(null)}
        data={{
          trackName: track?.name ?? title,
          date: session.startedAt,
          bestLapMs: best?.timeMs ?? null,
          trace: track?.outline ?? trace,
          personalBest: insights.isRecord,
          stats: [
            { label: t('metrics.laps'), value: String(laps.length) },
            { label: t('metrics.theoretical'), value: lap(insights.theoreticalMs) },
            {
              label: t('metrics.topSpeed'),
              value: String(
                Math.round(
                  speedValue(Math.max(0, ...laps.map((l) => l.maxSpeed)), settings.units) ?? 0,
                ),
              ),
              unit: unitLabel,
            },
          ],
        }}
      />
    </Screen>
  );
}

function SetupSummary({
  session,
  karts,
}: {
  session: { setup: import('@chrono/timing-core').SetupNotes };
  karts: readonly import('@chrono/timing-core').Kart[];
}) {
  const { t, i18n } = useTranslation('sessions');
  const theme = useTheme();
  const st = session.setup;
  const n = (v: number | null | undefined, d = 0) =>
    v == null ? PLACEHOLDER : formatLocaleNumber(v, d, i18n.language);
  const rows: [string, string][] = [];
  const kart = st.kartId ? karts.find((k) => k.id === st.kartId) : undefined;
  if (kart) rows.push([t('setup.kart'), kart.name]);
  if (st.tyrePressureFrontBar != null || st.tyrePressureRearBar != null)
    rows.push([
      t('setup.pressures'),
      `${n(st.tyrePressureFrontBar, 2)} / ${n(st.tyrePressureRearBar, 2)} bar`,
    ]);
  if (st.tyreCompound) rows.push([t('setup.compound'), st.tyreCompound]);
  if (st.sprocketFront != null || st.sprocketRear != null)
    rows.push([t('setup.sprockets'), `${n(st.sprocketFront)} / ${n(st.sprocketRear)}`]);
  if (st.weather) rows.push([t('setup.weather'), t(`setup.${st.weather}`)]);
  if (st.airTempC != null || st.trackTempC != null)
    rows.push([t('setup.temps'), `${n(st.airTempC)} °C / ${n(st.trackTempC)} °C`]);
  if (st.notes) rows.push([t('setup.notes'), st.notes]);
  if (rows.length === 0) return <Text color="textDim">{t('setup.empty')}</Text>;
  return (
    <Card testID="session-setup">
      {rows.map(([k, v]) => (
        <View
          key={k}
          style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space(3) }}
        >
          <Text color="textDim">{k}</Text>
          <Text tabular style={{ flexShrink: 1, textAlign: 'right' }}>
            {v}
          </Text>
        </View>
      ))}
    </Card>
  );
}
