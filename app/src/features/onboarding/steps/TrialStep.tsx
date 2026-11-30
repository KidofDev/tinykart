/**
 * Step 7 — guided trial lap: the demo replay runs in Live with `tour=1` (LiveTour bubbles), then
 * the end-of-session summary of that demo shows what the analysis looks like.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Button, Icon, Text, useTheme, type IconName } from '@/design';
import { useServices } from '@/features/common/hooks';
import { buildDemoReplay } from '@/features/simulator/trace';
import { setPendingReplay } from '@/stores/live';

/** Demo replay speed: ×4 shows several laps in about a minute. */
export const TRIAL_SPEED = 4;

const POINTS: readonly { icon: IconName; key: string }[] = [
  { icon: 'play', key: 'trial.point1' },
  { icon: 'info', key: 'trial.point2' },
  { icon: 'chart', key: 'trial.point3' },
];

export function TrialStep({
  done,
  onLaunched,
  onDone,
}: {
  done: boolean;
  /** persists `trialDone` before leaving for Live */
  onLaunched: () => Promise<unknown>;
  onDone: () => void;
}) {
  const { t } = useTranslation(['onboarding', 'live']);
  const theme = useTheme();
  const s = useServices();
  const [busy, setBusy] = useState(false);

  const launch = async () => {
    setBusy(true);
    try {
      const demo = buildDemoReplay();
      const track = { ...demo.track, name: t('live:simulator.demo') };
      const existing = await s.repos.tracks.get(track.id);
      if (!existing) await s.repos.tracks.upsert(track);
      await onLaunched();
      setPendingReplay({ fixes: demo.fixes, speed: TRIAL_SPEED });
      router.push({ pathname: '/live', params: { trackId: track.id, tour: '1' } });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: theme.space(5) }} testID="onboarding-trial">
      <View style={{ gap: theme.space(1) }}>
        <Text variant="title" accessibilityRole="header">
          {t('onboarding:trial.title')}
        </Text>
        <Text color="textDim">{t('onboarding:trial.body')}</Text>
      </View>
      <View style={{ gap: theme.space(3) }}>
        {POINTS.map((p) => (
          <View key={p.key} style={{ flexDirection: 'row', gap: theme.space(3) }}>
            <Icon name={p.icon} size={22} color="accent" />
            <Text style={{ flex: 1 }}>{t(`onboarding:${p.key}`)}</Text>
          </View>
        ))}
      </View>
      {done ? (
        <Text color="faster" testID="onboarding-trial-done">
          {t('onboarding:trial.done')}
        </Text>
      ) : (
        <Text variant="caption" color="textDim">
          {t('onboarding:trial.returnHint')}
        </Text>
      )}
      <Button
        label={done ? t('onboarding:trial.again') : t('onboarding:trial.start')}
        icon="play"
        variant={done ? 'secondary' : 'primary'}
        block
        size="lg"
        loading={busy}
        onPress={() => void launch()}
        testID="onboarding-trial-start"
      />
      {done ? (
        <Button
          label={t('onboarding:next')}
          block
          size="lg"
          onPress={onDone}
          testID="onboarding-trial-next"
        />
      ) : null}
    </View>
  );
}
