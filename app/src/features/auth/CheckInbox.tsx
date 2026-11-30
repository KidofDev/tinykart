/** "Check your inbox": open the mail app, resend after a countdown, change address. */
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Icon, Text, useTheme, useToast } from '@/design';
import { getAuthService, toAuthError } from '@/services/auth';
import type { AuthErrorCode } from '@/services/contracts';

import type { InboxKind } from './EmailForm';
import { openMailApp } from './openMailApp';
import { AuthErrorBanner, useCountdown } from './parts';

export const RESEND_SECONDS = 60;

export interface CheckInboxProps {
  kind: InboxKind;
  email: string;
  onChangeAddress: () => void;
}

export function CheckInbox({ kind, email, onChangeAddress }: CheckInboxProps) {
  const { t } = useTranslation('auth');
  const { space } = useTheme();
  const toast = useToast();
  const [left, restart] = useCountdown(RESEND_SECONDS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthErrorCode | null>(null);

  async function resend() {
    setBusy(true);
    setError(null);
    const auth = getAuthService();
    try {
      if (kind === 'signUp') await auth.resendVerification(email);
      else if (kind === 'magic') await auth.sendMagicLink(email);
      else await auth.sendPasswordReset(email);
      restart();
      toast.show({ message: t('inbox.resent'), tone: 'success' });
    } catch (e) {
      setError(toAuthError(e).code);
    } finally {
      setBusy(false);
    }
  }

  async function openMail() {
    if (!(await openMailApp())) toast.show({ message: t('inbox.noMailApp') });
  }

  return (
    <View style={{ gap: space(3) }} testID="auth-inbox">
      <View style={{ alignItems: 'center', paddingVertical: space(2) }}>
        <Icon name="check" size={48} color="accent" />
      </View>
      <Text variant="title" align="center" accessibilityRole="header">
        {t('inbox.title')}
      </Text>
      <Text align="center" testID="auth-inbox-message">
        {t(`inbox.${kind}`, { email })}
      </Text>
      <Text align="center" color="textDim" variant="caption">
        {t('inbox.spam')}
      </Text>
      <AuthErrorBanner code={error} />
      <Button
        label={t('inbox.openMail')}
        size="lg"
        block
        onPress={() => void openMail()}
        testID="auth-inbox-open-mail"
      />
      <Button
        label={left > 0 ? t('inbox.resendIn', { seconds: left }) : t('inbox.resend')}
        variant="secondary"
        block
        disabled={left > 0}
        loading={busy}
        onPress={() => void resend()}
        testID="auth-inbox-resend"
      />
      <Button
        label={t('inbox.change')}
        variant="ghost"
        block
        onPress={onChangeAddress}
        testID="auth-inbox-change"
      />
    </View>
  );
}
