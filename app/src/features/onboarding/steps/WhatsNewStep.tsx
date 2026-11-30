/**
 * Existing users after the update: a short "what's new" (accounts & backup, guided tour,
 * animations) and, when accounts are available, the offer to create one and import sessions.
 */
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Icon, Text, useTheme, type IconName } from '@/design';
import { getAuthService } from '@/services/auth';

export function WhatsNewStep({
  onAccount,
  onClose,
  busy,
}: {
  onAccount: () => void;
  onClose: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const configured = getAuthService().configured;
  const points: { icon: IconName; key: string }[] = [
    ...(configured ? [{ icon: 'export' as const, key: 'whatsNew.account' }] : []),
    { icon: 'flag', key: 'whatsNew.tour' },
    { icon: 'speed', key: 'whatsNew.motion' },
  ];
  return (
    <View style={{ gap: theme.space(5) }} testID="onboarding-whats-new">
      <Text variant="display" accessibilityRole="header">
        {t('whatsNew.title')}
      </Text>
      <View style={{ gap: theme.space(4) }}>
        {points.map((p) => (
          <View key={p.key} style={{ flexDirection: 'row', gap: theme.space(3) }}>
            <Icon name={p.icon} size={28} color="accent" />
            <View style={{ flex: 1, gap: theme.space(1) }}>
              <Text variant="headline">{t(`${p.key}.title`)}</Text>
              <Text color="textDim">{t(`${p.key}.body`)}</Text>
            </View>
          </View>
        ))}
      </View>
      {configured ? (
        <>
          <Button
            label={t('whatsNew.createAccount')}
            block
            size="lg"
            disabled={busy}
            onPress={onAccount}
            testID="onboarding-whats-new-account"
          />
          <Button
            label={t('later')}
            variant="ghost"
            block
            loading={busy}
            onPress={onClose}
            testID="onboarding-whats-new-close"
          />
        </>
      ) : (
        <Button
          label={t('whatsNew.close')}
          block
          size="lg"
          loading={busy}
          onPress={onClose}
          testID="onboarding-whats-new-close"
        />
      )}
    </View>
  );
}
