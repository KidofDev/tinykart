import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ActivityCard } from './components/ActivityCard';
import { BatteryIndicator } from './components/BatteryIndicator';
import { Badge } from './components/Badge';
import { Button } from './components/Button';
import { Card } from './components/Card';
import { Chip } from './components/Chip';
import { DeltaBadge } from './components/DeltaBadge';
import { Divider } from './components/Divider';
import { EmptyState } from './components/EmptyState';
import { Icon } from './components/Icon';
import { LapRow } from './components/LapRow';
import { batteryGauge, BATTERY_SEGMENTS, SegmentedGauge } from './components/SegmentedGauge';
import { IconButton } from './components/IconButton';
import { ListItem } from './components/ListItem';
import { LiveDisplay } from './components/LiveDisplay';
import { Metric } from './components/Metric';
import { NumericText } from './components/NumericText';
import { Screen } from './components/Screen';
import { SectionHeader } from './components/SectionHeader';
import { Segmented } from './components/Segmented';
import { ShareCard } from './components/ShareCard';
import { Sheet } from './components/Sheet';
import { SignalIndicator } from './components/SignalIndicator';
import { Text, type TextColor } from './components/Text';
import { NumberField } from './components/NumberField';
import { TextField } from './components/TextField';
import { Toggle } from './components/Toggle';
import { formatDeltaMs, formatTime } from './format';
import { iconNames } from './icons';
import { useTheme, useThemePreference, type ThemePreference } from './theme';
import type { TraceInputPoint } from './trace';

/** Synthetic kart-track loop (≈ 900 m) with a plausible speed profile, for previews. */
export function sampleTrace(n = 160): TraceInputPoint[] {
  const lat0 = 45.0;
  const lon0 = 4.0;
  const pts: TraceInputPoint[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 1 + 0.35 * Math.sin(3 * a) + 0.15 * Math.cos(5 * a);
    const x = Math.cos(a) * r * 1.6;
    const y = Math.sin(a) * r;
    const curvature = Math.abs(Math.sin(3 * a));
    pts.push({ lat: lat0 + y * 0.0008, lon: lon0 + x * 0.0011, speed: 12 + 14 * (1 - curvature) });
  }
  return pts;
}

const TRACE = sampleTrace();
const SWATCHES: TextColor[] = [
  'text',
  'textDim',
  'accent',
  'faster',
  'slower',
  'personalBest',
  'warning',
  'danger',
];

/** Internal design-system gallery. Not a route: the app mounts it in a developer menu. */
export function Gallery() {
  const { t } = useTranslation('common');
  const theme = useTheme();
  const { colors, space, radius } = theme;
  const [pref, setPref] = useThemePreference();
  const { width } = useWindowDimensions();
  const [toggle, setToggle] = useState(true);
  const [fieldText, setFieldText] = useState('');
  const [pressure, setPressure] = useState<number | null>(0.8);
  const [chip, setChip] = useState<'dry' | 'wet'>('dry');
  const [sheet, setSheet] = useState(false);
  const [delta, setDelta] = useState(-420);
  const liveW = Math.max(200, width - space(8));
  const liveH = Math.round((liveW * 9) / 19.5);

  return (
    <Screen scroll>
      <Text variant="display" accessibilityRole="header" style={{ marginTop: space(4) }}>
        {t('gallery.title')}
      </Text>
      <Segmented<ThemePreference>
        style={{ marginTop: space(4) }}
        accessibilityLabel={t('gallery.colors')}
        value={pref}
        onChange={setPref}
        options={[
          { value: 'system', label: t('theme.system') },
          { value: 'dark', label: t('theme.dark') },
          { value: 'light', label: t('theme.light') },
        ]}
      />

      <SectionHeader title={t('gallery.typography')} style={{ paddingHorizontal: 0 }} />
      <Text variant="display">{t('gallery.sampleTrack')}</Text>
      <Text variant="title">{t('gallery.sampleTitle')}</Text>
      <Text variant="headline">{t('gallery.sampleSubtitle')}</Text>
      <Text variant="body">{t('gallery.sampleBody')}</Text>
      <Text variant="label" color="textDim">
        {t('gallery.bestLap')}
      </Text>
      <Text variant="caption" color="textDim">
        {t('gallery.sampleSubtitle')}
      </Text>
      <NumericText value={formatTime(83456, 2)} variant="numericXL" />
      <NumericText value={formatTime(83456, 3)} variant="numericL" monospaceDigits />
      <NumericText value={formatTime(61234, 2)} variant="numericM" />
      <NumericText value="25 Hz" variant="numericS" color="textDim" />

      <SectionHeader title={t('gallery.colors')} style={{ paddingHorizontal: 0 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {SWATCHES.map((c) => (
          <View
            key={c}
            style={{
              width: 64,
              height: 40,
              borderRadius: radius.sm,
              backgroundColor: colors[c],
              borderWidth: 1,
              borderColor: colors.border,
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', marginTop: space(2), height: 12 }}>
        {colors.speedScale.map((c) => (
          <View key={c} style={{ flex: 1, backgroundColor: c }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', marginTop: space(2), height: 12 }}>
        {colors.sectors.map((c) => (
          <View key={c} style={{ flex: 1, backgroundColor: c }} />
        ))}
      </View>

      <SectionHeader title={t('gallery.buttons')} style={{ paddingHorizontal: 0 }} />
      <View style={{ gap: space(3) }}>
        <Button label={t('gallery.primary')} icon="play" size="lg" block haptic="tap" />
        <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
          <Button label={t('gallery.secondary')} variant="secondary" icon="import" />
          <Button label={t('gallery.ghost')} variant="ghost" />
          <Button label={t('gallery.danger')} variant="danger" icon="trash" size="sm" />
          <Button label={t('actions.loading')} loading />
        </View>
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <IconButton icon="share" accessibilityLabel={t('gallery.share')} />
          <IconButton icon="settings" variant="tonal" accessibilityLabel={t('gallery.controls')} />
          <IconButton icon="plus" variant="filled" accessibilityLabel={t('gallery.emptyAction')} />
        </View>
      </View>

      <SectionHeader title={t('gallery.controls')} style={{ paddingHorizontal: 0 }} />
      <View style={{ gap: space(3) }}>
        <Toggle label={t('gallery.toggle')} value={toggle} onValueChange={setToggle} />
        <TextField
          label={t('gallery.textField')}
          value={fieldText}
          onChangeText={setFieldText}
          placeholder={t('gallery.sampleTrack')}
          hint={t('gallery.textFieldHint')}
        />
        <NumberField
          label={t('gallery.numberField')}
          unit="bar"
          value={pressure}
          onChangeValue={setPressure}
          min={0.3}
          max={2}
          step={0.05}
        />
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <Chip
            label={t('gallery.chipDry')}
            selected={chip === 'dry'}
            onPress={() => setChip('dry')}
          />
          <Chip
            label={t('gallery.chipWet')}
            selected={chip === 'wet'}
            onPress={() => setChip('wet')}
          />
          <Chip label={t('gallery.sampleTrack')} icon="track" onPress={() => {}} />
        </View>
        <Button label={t('gallery.openSheet')} variant="secondary" onPress={() => setSheet(true)} />
        <Button label={t('gallery.retry')} error onPress={() => {}} />
      </View>

      <SectionHeader title={t('gallery.gauges')} style={{ paddingHorizontal: 0 }} />
      <Card style={{ gap: space(3) }}>
        <SegmentedGauge deltaMs={-250} accessibilityLabel={t('gallery.gaugeDelta')} animateIn />
        <SegmentedGauge deltaMs={200} accessibilityLabel={t('gallery.gaugeDelta')} />
        <SegmentedGauge
          value={batteryGauge(12).value}
          tone={batteryGauge(12).tone}
          segments={BATTERY_SEGMENTS}
          accessibilityLabel={t('gallery.gaugeBattery')}
        />
        <SegmentedGauge
          value={0.6}
          segments={16}
          accessibilityLabel={t('gallery.gaugeProgress')}
          animateIn
        />
      </Card>

      <SectionHeader title={t('gallery.badges')} style={{ paddingHorizontal: 0 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        <Badge tone="best" label={t('gallery.badgeBest')} />
        <Badge tone="faster" label={t('gallery.badgeFaster')} />
        <Badge tone="slower" label={t('gallery.badgeSlower')} />
        <Badge tone="warning" label={t('gallery.badgeWeakGps')} />
      </View>

      <SectionHeader title={t('gallery.data')} style={{ paddingHorizontal: 0 }} />
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Metric label={t('gallery.bestLap')} value={formatTime(61234)} deltaMs={-312} size="L" />
          <View style={{ alignItems: 'flex-end', gap: space(2) }}>
            <SignalIndicator quality="good" hz={25} />
            <SignalIndicator quality="fair" hz={10} />
            <SignalIndicator quality="poor" />
            <BatteryIndicator pct={76} />
            <BatteryIndicator pct={12} />
            <BatteryIndicator pct={44} charging />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(3) }}>
          <DeltaBadge deltaMs={-1234} />
          <DeltaBadge deltaMs={420} />
          <DeltaBadge deltaMs={0} />
          <DeltaBadge deltaMs={null} size="sm" />
        </View>
      </Card>

      <SectionHeader title={t('gallery.lapList')} style={{ paddingHorizontal: 0 }} />
      <Card padding={0}>
        <LapRow n={4} time="0:42.318" best deltaMs={-214} accessibilityLabel="4" />
        <LapRow n={5} time="0:42.620" selected deltaMs={302} accessibilityLabel="5" />
        <LapRow n={6} time="0:43.020" invalid invalidLabel="!" accessibilityLabel="6" />
      </Card>

      <SectionHeader title={t('gallery.lists')} style={{ paddingHorizontal: 0 }} />
      <ActivityCard
        title={t('gallery.sampleTitle')}
        subtitle={t('gallery.sampleTrack')}
        date={Date.UTC(2026, 10, 29, 9, 30)}
        trace={TRACE}
        personalBest
        onPress={() => {}}
        metrics={[
          { label: t('gallery.bestLap'), value: formatTime(61234), highlight: true },
          { label: t('gallery.laps'), value: '12' },
          { label: t('gallery.topSpeed'), value: '87', unit: t('gallery.kmh') },
        ]}
      />
      <Card padding={0} style={{ marginTop: space(3) }}>
        <ListItem
          icon="box"
          title={t('gallery.box')}
          subtitle={t('gallery.sampleSubtitle')}
          onPress={() => {}}
        />
        <Divider inset={16} />
        <ListItem
          icon="voice"
          title={t('gallery.toggle')}
          right={
            <Toggle
              accessibilityLabel={t('gallery.toggle')}
              value={toggle}
              onValueChange={setToggle}
            />
          }
        />
        <Divider inset={16} />
        <ListItem icon="trash" title={t('gallery.danger')} destructive onPress={() => {}} />
      </Card>
      <EmptyState
        icon="flag"
        title={t('gallery.emptyTitle')}
        message={t('gallery.emptyBody')}
        action={{ label: t('gallery.emptyAction'), onPress: () => {} }}
      />

      <SectionHeader title={t('gallery.icons')} style={{ paddingHorizontal: 0 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(4) }}>
        {iconNames.map((n) => (
          <Icon key={n} name={n} size={28} accessibilityLabel={n} />
        ))}
      </View>

      <SectionHeader
        title={t('gallery.live')}
        style={{ paddingHorizontal: 0 }}
        action={{
          label: formatDeltaMs(delta > 0 ? -420 : 380),
          onPress: () => setDelta(delta > 0 ? -420 : 380),
        }}
      />
      <View style={{ width: liveW, height: liveH, borderRadius: radius.md, overflow: 'hidden' }}>
        <LiveDisplay
          viewport={{ width: liveW, height: liveH }}
          orientation="landscape"
          lapTimeMs={41_300}
          deltaMs={delta}
          lastLapMs={62_480}
          bestLapMs={61_234}
          predictedMs={61_234 + delta}
          lapN={7}
          sector={1}
          sectorCount={3}
          signal="good"
          signalHz={25}
        />
      </View>

      <SectionHeader title={t('gallery.share')} style={{ paddingHorizontal: 0 }} />
      <ShareCard
        width={Math.min(360, liveW)}
        trackName={t('gallery.sampleTrack')}
        kicker={t('gallery.sampleTitle')}
        date={Date.UTC(2026, 10, 29, 9, 30)}
        bestLapMs={61_234}
        trace={TRACE}
        stats={[
          { label: t('gallery.laps'), value: '12' },
          { label: t('gallery.topSpeed'), value: '87', unit: t('gallery.kmh') },
          { label: t('gallery.consistency'), value: '94', unit: t('gallery.pct') },
        ]}
      />

      <Sheet visible={sheet} onClose={() => setSheet(false)} title={t('gallery.sheetTitle')}>
        <Text variant="body" color="textDim" style={{ marginBottom: space(4) }}>
          {t('gallery.sheetBody')}
        </Text>
        <Button label={t('actions.ok')} block onPress={() => setSheet(false)} />
      </Sheet>
    </Screen>
  );
}
