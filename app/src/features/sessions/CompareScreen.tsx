/** Ghost lap: two laps overlaid (speed curves, cumulative delta, traces). */
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { compareTraces } from '@chrono/timing-core';

import { Card, Chip, EmptyState, NumericText, Screen, Text, useTheme } from '@/design';
import { LineChart } from '@/features/charts/Charts';
import { delta, formatDeltaMsSafe, lap, speedUnitKey, speedValue } from '@/features/common/format';
import { useSettings } from '@/features/common/hooks';
import { TrackMap } from '@/features/map/TrackMap';

import { useLapTrace, useSessionData } from './useSessionData';

export function CompareScreen({ id, a, b }: { id: string; a?: string; b?: string }) {
  const { t } = useTranslation(['sessions', 'analysis']);
  const theme = useTheme();
  const [settings] = useSettings();
  const { data, loading } = useSessionData(id);
  const [refN, setRefN] = useState<number | null>(a ? Number(a) : null);
  const [cmpN, setCmpN] = useState<number | null>(b ? Number(b) : null);

  const laps = useMemo(() => data?.session.laps ?? [], [data]);
  const refLap = laps.find((l) => l.n === refN) ?? laps[0] ?? null;
  const cmpLap = laps.find((l) => l.n === cmpN) ?? laps[1] ?? null;
  const refTrace = useLapTrace(data, refLap);
  const cmpTrace = useLapTrace(data, cmpLap);
  const deltas = useMemo(() => {
    if (refTrace.length < 2 || cmpTrace.length < 2) return [];
    try {
      return compareTraces(refTrace, cmpTrace);
    } catch {
      return [];
    }
  }, [refTrace, cmpTrace]);

  if (!data || laps.length < 2 || !refLap || !cmpLap) {
    return (
      <Screen>{loading ? null : <EmptyState icon="chart" title={t('compare.needTwo')} />}</Screen>
    );
  }

  const refColor = theme.colors.textDim;
  const cmpColor = theme.colors.accent;
  const unit = t(speedUnitKey(settings.units));
  const finalDelta = cmpLap.timeMs - refLap.timeMs;

  const picker = (value: number, onChange: (n: number) => void, prefix: string) => (
    <ScrollView horizontal contentContainerStyle={{ gap: theme.space(2) }}>
      {laps.map((l) => (
        <Chip
          key={l.n}
          label={`${l.n} · ${lap(l.timeMs)}`}
          selected={value === l.n}
          onPress={() => onChange(l.n)}
          testID={`${prefix}-${l.n}`}
        />
      ))}
    </ScrollView>
  );

  const faster = finalDelta < 0;
  const deltaColor =
    finalDelta === 0 ? theme.colors.textDim : faster ? theme.colors.faster : theme.colors.slower;
  const glyph = finalDelta === 0 ? '' : faster ? '▲' : '▼';

  return (
    <Screen scroll contentStyle={{ gap: theme.space(3) }} testID="compare-screen">
      <Card style={{ gap: theme.space(2) }}>
        <Text variant="label" color="textDim">
          {t('compare.reference')}
        </Text>
        <Text variant="numericM" tabular>
          {`${t('compare.lapN', { n: refLap.n })} · ${lap(refLap.timeMs, 3)}`}
        </Text>
        {picker(refLap.n, setRefN, 'compare-ref')}
      </Card>
      <Card style={[{ gap: theme.space(2) }, { borderColor: cmpColor }]}>
        <Text variant="label" color="textDim">
          {t('compare.compared')}
        </Text>
        <Text variant="numericM" tabular>
          {`${t('compare.lapN', { n: cmpLap.n })} · ${lap(cmpLap.timeMs, 3)}`}
        </Text>
        {picker(cmpLap.n, setCmpN, 'compare-cmp')}
      </Card>

      <Card style={{ gap: theme.space(2) }}>
        <Text variant="label" color="textDim">
          {t('analysis:speedCompare.title')}
        </Text>
        <LineChart
          series={[
            {
              points: refTrace.map((p) => ({
                x: p.d,
                y: speedValue(p.speed, settings.units) ?? 0,
              })),
              color: refColor,
            },
            {
              points: cmpTrace.map((p) => ({
                x: p.d,
                y: speedValue(p.speed, settings.units) ?? 0,
              })),
              color: cmpColor,
            },
          ]}
          label={t('analysis:speedCompare.a11y', { a: refLap.n, b: cmpLap.n })}
          minLabel={(v) => `${Math.round(v)} ${unit}`}
          maxLabel={(v) => `${Math.round(v)} ${unit}`}
          testID="compare-speed-chart"
        />
        <Legend
          items={[
            { color: refColor, label: t('compare.lapN', { n: refLap.n }) },
            { color: cmpColor, label: t('compare.lapN', { n: cmpLap.n }) },
          ]}
        />
      </Card>

      <Card style={{ gap: theme.space(2) }}>
        <Text variant="label" color="textDim">
          {t('analysis:delta.title')}
        </Text>
        <LineChart
          series={[
            {
              points: deltas.map((d) => ({ x: d.d, y: d.deltaMs / 1000 })),
              color: finalDelta <= 0 ? theme.colors.faster : theme.colors.slower,
            },
          ]}
          zeroLine
          yZero
          label={t('analysis:delta.a11y', { value: delta(finalDelta) })}
          minLabel={(v) => t('analysis:delta.seconds', { value: formatDeltaMsSafe(v * 1000) })}
          maxLabel={(v) => t('analysis:delta.seconds', { value: formatDeltaMsSafe(v * 1000) })}
          testID="compare-delta-chart"
        />
        <Text variant="caption" color="textDim">
          {t('analysis:delta.hint')}
        </Text>
      </Card>

      <Card
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        testID="compare-final-delta"
        accessibilityLabel={`${t('compare.final')}, ${delta(finalDelta)}`}
      >
        <Text variant="label" color="textDim">
          {t('compare.final')}
        </Text>
        <NumericText
          value={`${glyph} ${t('analysis:delta.seconds', { value: formatDeltaMsSafe(finalDelta) })}`.trim()}
          variant="numericL"
          rawColor={deltaColor}
        />
      </Card>

      <Card style={{ gap: theme.space(2) }}>
        <Text variant="label" color="textDim">
          {t('analysis:map.overlay')}
        </Text>
        <TrackMap
          lines={[
            { points: refTrace, color: refColor, width: 5 },
            { points: cmpTrace, color: cmpColor, width: 3 },
          ]}
          label={t('analysis:map.overlayA11y')}
          testID="compare-map"
        />
      </Card>
    </Screen>
  );
}

function Legend({ items }: { items: { color: string; label: string }[] }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: theme.space(4) }}>
      {items.map((i) => (
        <View
          key={i.label}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(1) }}
        >
          <View style={{ width: 16, height: 4, borderRadius: 2, backgroundColor: i.color }} />
          <Text variant="caption">{i.label}</Text>
        </View>
      ))}
    </View>
  );
}
