/**
 * Routes under `app/account/*`:
 *  - `/account`          signed out: AuthPanel (settings) · signed in: the account block
 *  - `/account/import`   import of the local sessions after the account is created
 *  - `/account/reset`    new password (recovery link, or "change password" when signed in)
 *  - `/account/callback` landing of verification / magic links (the boot hook handles the token)
 * Without a configured backend, every route explains it and offers the way back.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

import {
  Button,
  EmptyState,
  Screen,
  Skeleton,
  Text,
  TextField,
  useTheme,
  useToast,
} from '@/design';
import { getAuthService, isInPasswordRecovery, toAuthError, useAuthState } from '@/services/auth';
import type { AuthErrorCode } from '@/services/contracts';
import { getSyncService } from '@/services/sync';

import { AccountSection } from './AccountSection';
import { AuthPanel } from './AuthPanel';
import { ImportFlow } from './ImportFlow';
import { useLinkStatus } from './linkStatus';
import { AuthErrorBanner, PasswordField } from './parts';
import { passwordIssue } from './validation';

const back = () => {
  if (router.canGoBack()) router.back();
  else router.replace('/settings');
};

/** After a successful sign-in: offer the import when local sessions were never uploaded. */
export async function afterSignIn(): Promise<void> {
  const c = await getSyncService()
    .localOnlyCount()
    .catch(() => ({ sessions: 0, tracks: 0 }));
  if (c.sessions > 0 || c.tracks > 0) router.replace('/account/import');
  else back();
}

function NotConfigured() {
  const { t } = useTranslation('auth');
  return (
    <EmptyState
      icon="info"
      title={t('account.title')}
      message={t('panel.unavailable')}
      action={{ label: t('callback.retry'), onPress: back }}
    />
  );
}

export function AccountScreen() {
  const { t } = useTranslation('auth');
  const state = useAuthState();
  const configured = getAuthService().configured;
  return (
    <Screen scroll testID="account-screen">
      <Stack.Screen options={{ title: t('account.title') }} />
      {!configured ? (
        <NotConfigured />
      ) : state.status === 'signedIn' ? (
        <AccountSection />
      ) : state.status === 'loading' ? (
        <Skeleton height={200} />
      ) : (
        <AuthPanel
          context="settings"
          onDone={() => void afterSignIn()}
          testID="account-auth-panel"
        />
      )}
    </Screen>
  );
}

export function ImportScreen() {
  const { t } = useTranslation('auth');
  return (
    <Screen scroll testID="account-import-screen">
      <Stack.Screen options={{ title: t('import.title') }} />
      <ImportFlow onFinish={back} />
    </Screen>
  );
}

export function ResetPasswordScreen() {
  const { t } = useTranslation('auth');
  const { space } = useTheme();
  const toast = useToast();
  const state = useAuthState();
  const link = useLinkStatus();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthErrorCode | null>(null);
  // Changing the password from the account screen needs a fresh proof of identity: a 6-digit code
  // e-mailed by `reauthenticate()` (Supabase `secure_password_change`). A recovery link is the proof.
  const needsCode = !isInPasswordRecovery();
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');

  const issue = passwordIssue(pw);
  const mismatch = confirm.length > 0 && confirm !== pw;
  const codeOk = !needsCode || /^\d{6}$/.test(code.trim());
  const canSave = !issue && pw === confirm && codeOk && !busy;

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      await getAuthService().reauthenticate();
      setCodeSent(true);
    } catch (e) {
      setError(toAuthError(e).code);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setTouched(true);
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      await getAuthService().updatePassword(pw, needsCode ? code.trim() : undefined);
      toast.show({ message: t('reset.done'), tone: 'success' });
      back();
    } catch (e) {
      setError(toAuthError(e).code);
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (!getAuthService().configured) {
    body = <NotConfigured />;
  } else if (link.state === 'working' || state.status === 'loading') {
    body = (
      <View style={{ gap: space(3) }} testID="reset-waiting">
        <Text color="textDim">{t('reset.waiting')}</Text>
        <Skeleton height={52} />
        <Skeleton height={52} />
      </View>
    );
  } else if (state.status !== 'signedIn') {
    body = (
      <View style={{ gap: space(3) }} testID="reset-expired">
        <AuthErrorBanner code={link.state === 'error' ? (link.error ?? 'unknown') : null} />
        <Text>{t('reset.expired')}</Text>
        <Button
          label={t('reset.again')}
          size="lg"
          block
          onPress={() => router.replace('/account')}
          testID="reset-again"
        />
      </View>
    );
  } else if (needsCode && !codeSent) {
    body = (
      <View style={{ gap: space(3) }} testID="reset-reauth">
        <Text variant="title" accessibilityRole="header">
          {t('reset.reauthTitle')}
        </Text>
        <Text color="textDim">{t('reset.reauthMessage', { email: state.user.email ?? '' })}</Text>
        <AuthErrorBanner code={error} />
        <Button
          label={t('reset.sendCode')}
          size="lg"
          block
          loading={busy}
          onPress={() => void sendCode()}
          testID="reset-send-code"
        />
      </View>
    );
  } else {
    const pwError =
      touched && issue
        ? issue.key === 'passwordShort'
          ? t('email.passwordShort', { count: issue.count })
          : t('email.passwordWeak')
        : null;
    body = (
      <View style={{ gap: space(3) }} testID="reset-form">
        <Text variant="title" accessibilityRole="header">
          {t('reset.title')}
        </Text>
        <Text color="textDim">
          {isInPasswordRecovery() ? t('reset.message') : (state.user.email ?? t('reset.message'))}
        </Text>
        {needsCode ? (
          <>
            <Text color="textDim">{t('reset.codeSent', { email: state.user.email ?? '' })}</Text>
            <TextField
              label={t('reset.code')}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
              hint={t('reset.codeHint')}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={6}
              testID="reset-code"
            />
            <Button
              label={t('reset.resendCode')}
              variant="ghost"
              block
              disabled={busy}
              onPress={() => void sendCode()}
              testID="reset-resend-code"
            />
          </>
        ) : null}
        <PasswordField
          label={t('reset.password')}
          value={pw}
          onChangeText={(v) => {
            setPw(v);
            if (v.length >= 8) setTouched(true);
          }}
          onBlur={() => setTouched(pw.length > 0)}
          error={pwError}
          hint={t('email.passwordHint')}
          autoComplete="new-password"
          textContentType="newPassword"
          testID="reset-password"
        />
        <PasswordField
          label={t('reset.confirm')}
          value={confirm}
          onChangeText={setConfirm}
          error={mismatch ? t('reset.mismatch') : null}
          autoComplete="new-password"
          textContentType="newPassword"
          onSubmitEditing={() => void save()}
          testID="reset-confirm"
        />
        <AuthErrorBanner code={error} />
        <Button
          label={t('reset.submit')}
          size="lg"
          block
          disabled={!canSave}
          loading={busy}
          onPress={() => void save()}
          testID="reset-submit"
        />
      </View>
    );
  }

  return (
    <Screen scroll testID="account-reset-screen">
      <Stack.Screen options={{ title: t('reset.title') }} />
      {body}
    </Screen>
  );
}

export function AuthCallbackScreen() {
  const { t } = useTranslation('auth');
  const { space } = useTheme();
  const state = useAuthState();
  const link = useLinkStatus();
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setTimedOut(true), 15_000);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (state.status === 'signedIn' && link.state !== 'working') void afterSignIn();
  }, [state.status, link.state]);

  const failed = link.state === 'error' || (timedOut && state.status !== 'signedIn');
  return (
    <Screen testID="account-callback-screen">
      <Stack.Screen options={{ title: t('callback.title') }} />
      {!getAuthService().configured ? (
        <NotConfigured />
      ) : failed ? (
        <View style={{ gap: space(3) }} testID="callback-failed">
          <Text variant="title" accessibilityRole="header">
            {t('callback.failed')}
          </Text>
          <AuthErrorBanner code={link.state === 'error' ? (link.error ?? 'unknown') : 'unknown'} />
          <Button
            label={t('callback.retry')}
            size="lg"
            block
            onPress={() => router.replace('/account')}
            testID="callback-retry"
          />
        </View>
      ) : (
        <View style={{ gap: space(3) }} testID="callback-working">
          <Text color="textDim">{t('callback.working')}</Text>
          <Skeleton height={24} width="70%" />
          <Skeleton height={52} />
        </View>
      )}
    </Screen>
  );
}
