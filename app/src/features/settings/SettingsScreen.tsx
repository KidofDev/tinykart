/**
 * Settings, simple first: account, pilot profile, display, voice & haptics, equipment, data, help.
 * Expert timing options (minimum lap, GPS accuracy, delta reference, source, map tiles) sit in a
 * folded "Advanced" group. "Erase everything" keeps its confirmation (irreversible and global).
 */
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
  useToast,
  type ThemePreference,
} from '@/design';
import { clearAll, getDatabase } from '@/data';
import { AccountSection } from '@/features/auth/AccountSection';
import { CommunitySection } from '@/features/community/CommunitySection';
import { MAP_ATTRIBUTION } from '@/features/common/constants';
import { useServices, useSettings } from '@/features/common/hooks';
import { resetPendingDeletes } from '@/features/common/pendingDeletes';
import { shareBackup } from '@/features/share/actions';
import { useImportFile } from '@/features/sessions/useImportFile';
import {
  DEFAULT_SETTINGS,
  useSettingsStore,
  type LanguagePref,
  type SpeedUnit,
} from '@/stores/settings';

import { ProfileSheet, profileSummary } from './ProfileSheet';

const MIN_LAP = ['10000', '15000', '20000', '30000'] as const;
const MAX_ACC = ['10', '15', '25', '50'] as const;

export function SettingsScreen() {
  const { t, i18n } = useTranslation(['settings', 'live']);
  const theme = useTheme();
  const s = useServices();
  const toast = useToast();
  const [settings, update] = useSettings();
  const [themePref, setThemePref] = useThemePreference();
  const importFile = useImportFile();
  const [busy, setBusy] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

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
            resetPendingDeletes();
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

  const resetTips = () => {
    void update({ tipsSeen: {}, tipsEnabled: true });
    toast.show({ message: t('settings:help.tipsResetDone'), tone: 'success' });
  };

  const profile = settings.profile;
  const profileLine = profileSummary(profile, t);

  return (
    <Screen scroll contentStyle={{ gap: theme.space(4) }} testID="settings-screen">
      <Text variant="display" accessibilityRole="header">
        {t('settings:title')}
      </Text>

      <AccountSection />
      <CommunitySection />

      <SectionHeader title={t('settings:profile.title')} />
      <Card padding={0}>
        <ListItem
          title={profile.firstName.trim() || t('settings:profile.empty')}
          subtitle={profileLine || t('settings:profile.emptyHint')}
          icon="kart"
          chevron
          onPress={() => setProfileOpen(true)}
          testID="settings-profile"
        />
      </Card>

      <SectionHeader title={t('settings:appearance.title')} />
      <Card style={{ gap: theme.space(2) }}>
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
      <Card style={{ gap: theme.space(2) }}>
        <Toggle
          label={t('settings:voice.enabled')}
          value={settings.voice.enabled}
          onValueChange={(v) => void update({ voice: { enabled: v } })}
          testID="settings-voice-enabled"
        />
        {settings.voice.enabled ? (
          <>
            <Toggle
              label={t('settings:voice.lapTime')}
              value={settings.voice.lapTime}
              onValueChange={(v) => void update({ voice: { lapTime: v } })}
              testID="settings-voice-lap"
            />
            <Toggle
              label={t('settings:voice.delta')}
              value={settings.voice.delta}
              onValueChange={(v) => void update({ voice: { delta: v } })}
              testID="settings-voice-delta"
            />
            <Toggle
              label={t('settings:voice.bestLap')}
              value={settings.voice.bestLap}
              onValueChange={(v) => void update({ voice: { bestLap: v } })}
              testID="settings-voice-best"
            />
            <Toggle
              label={t('settings:voice.sectors')}
              value={settings.voice.sectors}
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
          </>
        ) : null}
        <Divider />
        <Toggle
          label={t('settings:haptics')}
          value={settings.haptics}
          onValueChange={(v) => void update({ haptics: v })}
          testID="settings-haptics"
        />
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
      <Card style={{ gap: theme.space(2) }}>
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

      <SectionHeader title={t('settings:help.title')} />
      <View style={{ gap: theme.space(1) }}>
        <ListItem
          title={t('settings:help.replay')}
          subtitle={t('settings:help.replayHint')}
          icon="play"
          chevron
          onPress={() => router.push({ pathname: '/onboarding', params: { replay: '1' } })}
          testID="settings-replay-onboarding"
        />
        <Card style={{ gap: theme.space(2) }}>
          <Toggle
            label={t('settings:help.tips')}
            value={settings.tipsEnabled}
            onValueChange={(v) => void update({ tipsEnabled: v })}
            testID="settings-tips"
          />
          <Text variant="caption" color="textDim">
            {t('settings:help.tipsHint')}
          </Text>
        </Card>
        <ListItem
          title={t('settings:help.tipsReset')}
          icon="info"
          onPress={resetTips}
          testID="settings-tips-reset"
        />
      </View>

      <Card padding={0}>
        <ListItem
          title={t('settings:advanced.title')}
          subtitle={t('settings:advanced.subtitle')}
          icon={advanced ? 'chevronUp' : 'gear'}
          onPress={() => setAdvanced((a) => !a)}
          accessibilityHint={
            advanced ? t('settings:advanced.collapse') : t('settings:advanced.expand')
          }
          testID="settings-advanced"
        />
      </Card>
      {advanced ? (
        <Card style={{ gap: theme.space(2) }} testID="settings-advanced-panel">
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
          <Divider />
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
            label={t('settings:maps.tiles')}
            value={settings.mapTiles}
            onValueChange={(v) => void update({ mapTiles: v })}
            testID="settings-map-tiles"
          />
          <Text variant="caption" color="textDim">
            {t('settings:maps.hint', { attribution: MAP_ATTRIBUTION })}
          </Text>
        </Card>
      ) : null}

      <ListItem
        title={t('settings:about.title')}
        subtitle={t('settings:about.subtitle')}
        icon="info"
        chevron
        onPress={() => router.push('/about')}
        testID="settings-about"
      />

      <ProfileSheet
        visible={profileOpen}
        profile={profile}
        onClose={() => setProfileOpen(false)}
        onSave={(p) => {
          void update({ profile: p });
          setProfileOpen(false);
        }}
      />
    </Screen>
  );
}
