/** Settings: appearance, units, voice, haptics, timing, source, screen-off, maps, karts, KartBox, data, about. */
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { useTranslation } from 'react-i18next';

import {
  Card,
  Divider,
  ListItem,
  Screen,
  SectionHeader,
  Segmented,
  Text,
  Toggle,
  useTheme,
  useThemePreference,
  type ThemePreference,
} from '@/design';
import { clearAll, getDatabase } from '@/data';
import { MAP_ATTRIBUTION } from '@/features/common/constants';
import { useServices, useSettings } from '@/features/common/hooks';
import { shareBackup } from '@/features/share/actions';
import { useImportFile } from '@/features/sessions/useImportFile';
import {
  DEFAULT_SETTINGS,
  useSettingsStore,
  type LanguagePref,
  type SpeedUnit,
} from '@/stores/settings';

const MIN_LAP = ['10000', '15000', '20000', '30000'] as const;
const MAX_ACC = ['10', '15', '25', '50'] as const;

export function SettingsScreen() {
  const { t, i18n } = useTranslation(['settings', 'live']);
  const theme = useTheme();
  const s = useServices();
  const [settings, update] = useSettings();
  const [themePref, setThemePref] = useThemePreference();
  const importFile = useImportFile();
  const [busy, setBusy] = useState(false);

  const toggleBackground = (v: boolean) => {
    if (v) router.push('/permissions/background');
    else void update({ backgroundTracking: false });
  };

  const testVoice = () => {
    Speech.speak(t('settings:voice.sample'), {
      language: i18n.language === 'en' ? 'en-GB' : 'fr-FR',
      rate: settings.voice.rate,
    });
  };

  const eraseAll = () =>
    Alert.alert(t('settings:data.eraseTitle'), t('settings:data.eraseMessage'), [
      { text: t('settings:data.cancel'), style: 'cancel' },
      {
        text: t('settings:data.eraseConfirm'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await clearAll(await getDatabase());
            useSettingsStore.getState().reset();
            await update({ ...DEFAULT_SETTINGS, onboardingDone: true });
            Alert.alert(t('settings:data.erased'));
          })();
        },
      },
    ]);

  const backup = async () => {
    setBusy(true);
    const res = await shareBackup(s, t('settings:data.backupDialog'));
    setBusy(false);
    if (!res.ok) Alert.alert(t('settings:data.errorTitle'), t('settings:data.backupError'));
  };

  return (
    <Screen scroll testID="settings-screen">
      <Text variant="display" accessibilityRole="header">
        {t('settings:title')}
      </Text>

      <SectionHeader title={t('settings:appearance.title')} />
      <Card>
        <Text variant="label" color="textDim">
          {t('settings:appearance.theme')}
        </Text>
        <Segmented<ThemePreference>
          value={themePref}
          onChange={setThemePref}
          accessibilityLabel={t('settings:appearance.theme')}
          options={[
            { value: 'system', label: t('settings:appearance.system') },
            { value: 'dark', label: t('settings:appearance.dark') },
            { value: 'light', label: t('settings:appearance.light') },
          ]}
          testID="settings-theme"
        />
        <Text variant="label" color="textDim">
          {t('settings:appearance.language')}
        </Text>
        <Segmented<LanguagePref>
          value={settings.language}
          onChange={(v) => void update({ language: v })}
          accessibilityLabel={t('settings:appearance.language')}
          options={[
            { value: 'system', label: t('settings:appearance.system') },
            { value: 'fr', label: 'Français' },
            { value: 'en', label: 'English' },
          ]}
          testID="settings-language"
        />
        <Text variant="label" color="textDim">
          {t('settings:appearance.units')}
        </Text>
        <Segmented<SpeedUnit>
          value={settings.units}
          onChange={(v) => void update({ units: v })}
          accessibilityLabel={t('settings:appearance.units')}
          options={[
            { value: 'kmh', label: t('live:labels.speedKmh') },
            { value: 'mph', label: t('live:labels.speedMph') },
          ]}
          testID="settings-units"
        />
      </Card>

      <SectionHeader title={t('settings:voice.title')} />
      <Card>
        <Toggle
          label={t('settings:voice.enabled')}
          value={settings.voice.enabled}
          onValueChange={(v) => void update({ voice: { enabled: v } })}
          testID="settings-voice-enabled"
        />
        <Toggle
          label={t('settings:voice.lapTime')}
          value={settings.voice.lapTime}
          disabled={!settings.voice.enabled}
          onValueChange={(v) => void update({ voice: { lapTime: v } })}
          testID="settings-voice-lap"
        />
        <Toggle
          label={t('settings:voice.delta')}
          value={settings.voice.delta}
          disabled={!settings.voice.enabled}
          onValueChange={(v) => void update({ voice: { delta: v } })}
          testID="settings-voice-delta"
        />
        <Toggle
          label={t('settings:voice.bestLap')}
          value={settings.voice.bestLap}
          disabled={!settings.voice.enabled}
          onValueChange={(v) => void update({ voice: { bestLap: v } })}
          testID="settings-voice-best"
        />
        <Toggle
          label={t('settings:voice.sectors')}
          value={settings.voice.sectors}
          disabled={!settings.voice.enabled}
          onValueChange={(v) => void update({ voice: { sectors: v } })}
          testID="settings-voice-sectors"
        />
        <ListItem
          title={t('settings:voice.test')}
          subtitle={t('settings:voice.hint')}
          icon="voice"
          onPress={testVoice}
          testID="settings-voice-test"
        />
        <Divider />
        <Toggle
          label={t('settings:haptics')}
          value={settings.haptics}
          onValueChange={(v) => void update({ haptics: v })}
          testID="settings-haptics"
        />
      </Card>

      <SectionHeader title={t('settings:timing.title')} />
      <Card>
        <Text variant="label" color="textDim">
          {t('settings:timing.minLap')}
        </Text>
        <Segmented<(typeof MIN_LAP)[number]>
          value={
            (MIN_LAP.find((v) => Number(v) === settings.minLapMs) ??
              '15000') as (typeof MIN_LAP)[number]
          }
          onChange={(v) => void update({ minLapMs: Number(v) })}
          accessibilityLabel={t('settings:timing.minLap')}
          options={MIN_LAP.map((v) => ({ value: v, label: `${Number(v) / 1000} s` }))}
          testID="settings-min-lap"
        />
        <Text variant="label" color="textDim">
          {t('settings:timing.maxAcc')}
        </Text>
        <Segmented<(typeof MAX_ACC)[number]>
          value={
            (MAX_ACC.find((v) => Number(v) === settings.maxHAccM) ??
              '25') as (typeof MAX_ACC)[number]
          }
          onChange={(v) => void update({ maxHAccM: Number(v) })}
          accessibilityLabel={t('settings:timing.maxAcc')}
          options={MAX_ACC.map((v) => ({ value: v, label: `${v} m` }))}
          testID="settings-max-acc"
        />
        <Text variant="caption" color="textDim">
          {t('settings:timing.hint')}
        </Text>
        <Text variant="label" color="textDim">
          {t('settings:timing.deltaAgainst')}
        </Text>
        <Segmented<'record' | 'session'>
          value={settings.deltaAgainst}
          onChange={(v) => void update({ deltaAgainst: v })}
          accessibilityLabel={t('settings:timing.deltaAgainst')}
          options={[
            { value: 'record', label: t('settings:timing.deltaRecord') },
            { value: 'session', label: t('settings:timing.deltaSession') },
          ]}
          testID="settings-delta-against"
        />
        <Text variant="label" color="textDim">
          {t('settings:timing.source')}
        </Text>
        <Segmented<'kartbox' | 'phone'>
          value={settings.preferredSource}
          onChange={(v) => void update({ preferredSource: v })}
          accessibilityLabel={t('settings:timing.source')}
          options={[
            { value: 'kartbox', label: t('settings:timing.sourceAuto') },
            { value: 'phone', label: t('settings:timing.sourcePhone') },
          ]}
          testID="settings-source"
        />
        <Divider />
        <Toggle
          label={t('settings:background.toggle')}
          value={settings.backgroundTracking}
          onValueChange={toggleBackground}
          testID="settings-background"
        />
        <Text variant="caption" color="textDim">
          {t('settings:background.hint')}
        </Text>
      </Card>

      <SectionHeader title={t('settings:maps.title')} />
      <Card>
        <Toggle
          label={t('settings:maps.tiles')}
          value={settings.mapTiles}
          onValueChange={(v) => void update({ mapTiles: v })}
          testID="settings-map-tiles"
        />
        <Text variant="caption" color="textDim">
          {t('settings:maps.hint', { attribution: MAP_ATTRIBUTION })}
        </Text>
      </Card>

      <SectionHeader title={t('settings:equipment.title')} />
      <View style={{ gap: theme.space(1) }}>
        <ListItem
          title={t('settings:kartbox.title')}
          subtitle={t('settings:kartbox.subtitle')}
          icon="box"
          chevron
          onPress={() => router.push('/kartbox')}
          testID="settings-kartbox"
        />
        <ListItem
          title={t('settings:karts.title')}
          subtitle={t('settings:karts.subtitle')}
          icon="kart"
          chevron
          onPress={() => router.push('/karts')}
          testID="settings-karts"
        />
      </View>

      <SectionHeader title={t('settings:data.title')} />
      <View style={{ gap: theme.space(1) }}>
        <ListItem
          title={t('settings:data.backup')}
          subtitle={t('settings:data.backupHint')}
          icon="export"
          disabled={busy}
          onPress={() => void backup()}
          testID="settings-backup"
        />
        <ListItem
          title={t('settings:data.import')}
          subtitle={t('settings:data.importHint')}
          icon="import"
          onPress={() => void importFile()}
          testID="settings-import"
        />
        <ListItem
          title={t('settings:data.erase')}
          icon="trash"
          destructive
          onPress={eraseAll}
          testID="settings-erase"
        />
      </View>

      <SectionHeader title={t('settings:about.title')} />
      <ListItem
        title={t('settings:about.title')}
        subtitle={t('settings:about.subtitle')}
        icon="info"
        chevron
        onPress={() => router.push('/about')}
        testID="settings-about"
      />
    </Screen>
  );
}
