/**
 * Step 8 — recap (account, profile, hardware, track; each row reopens its step) and the big
 * "Start my first real session" button. A secondary link goes home.
 */
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, ListItem, Text, useTheme } from '@/design';
import { useData, useServices, useSettings } from '@/features/common/hooks';
import { getAuthService, useAuthState } from '@/services/auth';
import type { OnboardingState, OnboardingStep } from '@/services/contracts';

export function DoneStep({
  state,
  onEdit,
  onLaunch,
  onHome,
  busy,
}: {
  state: OnboardingState;
  onEdit: (step: OnboardingStep) => void;
  onLaunch: () => void;
  onHome: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const s = useServices();
  const [settings] = useSettings();
  const auth = useAuthState();
  const configured = getAuthService().configured;
  const trackId = state.data.trackId ?? null;
  const track = useData(
    () => (trackId ? s.repos.tracks.get(trackId) : Promise.resolve(null)),
    trackId ?? '',
  );

  const p = settings.profile;
  const profileParts = [
    p.firstName,
    p.level ? t(`profile.levels.${p.level}`) : null,
    p.kartType ? t(`profile.kartTypes.${p.kartType}`) : null,
    p.category || null,
  ].filter((x): x is string => !!x);

  const account = !configured
    ? t('done.accountUnavailable')
    : auth.status === 'signedIn'
      ? (auth.user.email ?? t('done.accountSignedIn'))
      : t('done.accountNone');
  const source = state.data.source ?? (state.skipped.includes('hardware') ? null : undefined);
  const hardware =
    source === 'kartbox'
      ? t('source.kartbox.title')
      : source === 'phone'
        ? t('source.phone.title')
        : t('done.hardwareLater');
  const trackLabel = trackId
    ? (track.data?.name ?? '…')
    : state.completed.includes('track')
      ? t('done.trackLearn')
      : t('done.trackLater');

  return (
    <View style={{ gap: theme.space(5) }} testID="onboarding-done">
      <View style={{ gap: theme.space(1) }}>
        <Text variant="display" accessibilityRole="header">
          {p.firstName ? t('done.titleNamed', { name: p.firstName }) : t('done.title')}
        </Text>
        <Text color="textDim">{t('done.body')}</Text>
      </View>
      <Card padding={0}>
        {configured ? (
          <ListItem
            title={t('done.account')}
            subtitle={account}
            icon="settings"
            onPress={() => onEdit('account')}
            testID="onboarding-recap-account"
          />
        ) : null}
        <ListItem
          title={t('done.profile')}
          subtitle={profileParts.length ? profileParts.join(' · ') : t('done.profileEmpty')}
          icon="kart"
          onPress={() => onEdit('profile')}
          testID="onboarding-recap-profile"
        />
        <ListItem
          title={t('done.hardware')}
          subtitle={hardware}
          icon={source === 'kartbox' ? 'box' : 'gps'}
          onPress={() => onEdit('hardware')}
          testID="onboarding-recap-hardware"
        />
        <ListItem
          title={t('done.track')}
          subtitle={trackLabel}
          icon="flag"
          onPress={() => onEdit('track')}
          testID="onboarding-recap-track"
        />
      </Card>
      <Text variant="caption" color="textDim">
        {t('done.editLater')}
      </Text>
      <Button
        label={t('done.launch')}
        icon="play"
        block
        size="lg"
        loading={busy}
        onPress={onLaunch}
        testID="onboarding-launch"
      />
      <Button
        label={t('done.home')}
        variant="ghost"
        block
        disabled={busy}
        onPress={onHome}
        testID="onboarding-finish"
      />
    </View>
  );
}
