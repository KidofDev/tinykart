/**
 * Step 5 — hardware. "I have a KartBox" → animated guided pairing; "I use my phone" → mount
 * tips. The choice writes `settings.preferredSource`.
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Icon, Text, useTheme, type IconName } from '@/design';
import { useSettings } from '@/features/common/hooks';

import { PhoneMountArt } from '../Illustrations';
import { KartBoxPairingGuide } from '../KartBoxPairingGuide';

type Choice = 'kartbox' | 'phone' | 'skip';
type View_ = 'choice' | 'pair' | 'mount';

const MOUNT_TIPS = ['tip1', 'tip2', 'tip3'] as const;

export function HardwareStep({
  initialSource,
  onDone,
  onSkip,
}: {
  initialSource: 'kartbox' | 'phone' | undefined;
  onDone: (source: 'kartbox' | 'phone') => void;
  onSkip: () => void;
}) {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const [, update] = useSettings();
  const [choice, setChoice] = useState<Choice>(initialSource ?? 'phone');
  const [view, setView] = useState<View_>('choice');

  const confirm = async (source: 'kartbox' | 'phone') => {
    await update({ preferredSource: source });
    onDone(source);
  };

  if (view === 'pair') {
    return (
      <KartBoxPairingGuide testID="onboarding-pairing" onDone={() => void confirm('kartbox')} />
    );
  }

  if (view === 'mount') {
    return (
      <View style={{ gap: theme.space(4) }} testID="onboarding-mount">
        <View style={{ alignItems: 'center' }}>
          <PhoneMountArt />
        </View>
        <Text variant="title" accessibilityRole="header">
          {t('mount.title')}
        </Text>
        {MOUNT_TIPS.map((k, i) => (
          <View key={k} style={{ flexDirection: 'row', gap: theme.space(3) }}>
            <Text variant="headline" color="accent" tabular>
              {String(i + 1)}
            </Text>
            <Text style={{ flex: 1 }}>{t(`mount.${k}`)}</Text>
          </View>
        ))}
        <Button
          label={t('next')}
          block
          size="lg"
          onPress={() => void confirm('phone')}
          testID="onboarding-mount-next"
        />
      </View>
    );
  }

  const opt = (value: Choice, icon: IconName) => {
    const checked = choice === value;
    return (
      <Pressable
        onPress={() => setChoice(value)}
        accessibilityRole="radio"
        accessibilityState={{ checked }}
        accessibilityLabel={`${t(`source.${value}.title`)}. ${t(`source.${value}.body`)}`}
        testID={`onboarding-source-${value}`}
        style={({ pressed }) => ({
          minHeight: theme.hitSlop,
          padding: theme.space(4),
          borderRadius: theme.radius.lg,
          borderWidth: checked ? 2 : 1,
          borderColor: checked ? theme.colors.accent : theme.colors.border,
          backgroundColor: pressed
            ? theme.colors.surfaceAlt
            : checked
              ? theme.colors.surface
              : theme.colors.bg,
        })}
      >
        <View style={{ flexDirection: 'row', gap: theme.space(3), alignItems: 'center' }}>
          <Icon name={icon} size={28} color={checked ? 'accent' : 'textDim'} />
          <View style={{ flex: 1 }}>
            <Text variant="headline">{t(`source.${value}.title`)}</Text>
            <Text color="textDim">{t(`source.${value}.body`)}</Text>
          </View>
          {checked ? <Icon name="check" color="accent" /> : null}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ gap: theme.space(4) }} testID="onboarding-hardware">
      <Text variant="title" accessibilityRole="header">
        {t('source.title')}
      </Text>
      <View accessibilityRole="radiogroup" style={{ gap: theme.space(3) }}>
        {opt('kartbox', 'box')}
        {opt('phone', 'gps')}
        {opt('skip', 'info')}
      </View>
      <Button
        label={t('next')}
        block
        size="lg"
        onPress={() =>
          choice === 'skip' ? onSkip() : setView(choice === 'kartbox' ? 'pair' : 'mount')
        }
        testID="onboarding-source-next"
      />
    </View>
  );
}
