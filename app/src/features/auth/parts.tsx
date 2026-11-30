/** Small shared pieces of the account UI. */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Icon, Text, TextField, useTheme, type TextFieldProps } from '@/design';
import type { AuthErrorCode } from '@/services/contracts';

/** Cause + fix for an AuthError code, announced to screen readers. Nothing for `cancelled`. */
export function AuthErrorBanner({ code, testID }: { code: AuthErrorCode | null; testID?: string }) {
  const { t } = useTranslation('auth');
  const { colors, space, radius } = useTheme();
  if (!code || code === 'cancelled') return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      testID={testID ?? 'auth-error'}
      style={{
        flexDirection: 'row',
        gap: space(2),
        alignItems: 'flex-start',
        padding: space(3),
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: colors.danger,
        backgroundColor: colors.surface,
      }}
    >
      <Icon name="warning" size={20} color="danger" />
      <Text style={{ flex: 1 }}>{t(`errors.${code}`)}</Text>
    </View>
  );
}

/** Password field with a visible "Show / Hide" toggle (44 pt), secure by default. */
export function PasswordField(
  props: Omit<TextFieldProps, 'secureTextEntry' | 'trailing'> & { testID: string },
) {
  const { t } = useTranslation('auth');
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      secureTextEntry={!visible}
      trailing={
        <Button
          label={visible ? t('email.hide') : t('email.show')}
          accessibilityLabel={visible ? t('email.hideA11y') : t('email.showA11y')}
          variant="ghost"
          size="sm"
          onPress={() => setVisible((v) => !v)}
          testID={`${props.testID}-toggle`}
        />
      }
    />
  );
}

/** Seconds left before "Resend" is allowed again (counts down to 0). */
export function useCountdown(seconds: number): [number, () => void] {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [left]);
  return [left, () => setLeft(seconds)];
}
