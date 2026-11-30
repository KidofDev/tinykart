/**
 * E-mail sign-up / sign-in / forgotten password. Live validation (errors appear once a field has
 * been left or the form submitted, then follow every keystroke), show / hide password, one
 * primary action, server errors as cause + fix.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Text, TextField, useTheme } from '@/design';
import { getAuthService, toAuthError } from '@/services/auth';
import type { AuthErrorCode } from '@/services/contracts';

import { AuthErrorBanner, PasswordField } from './parts';
import { isValidEmail, passwordIssue } from './validation';

export type EmailMode = 'signUp' | 'signIn' | 'forgot';
export type InboxKind = 'signUp' | 'magic' | 'reset';

export interface EmailFormProps {
  initialMode?: EmailMode;
  initialEmail?: string;
  onSignedIn: () => void;
  onInbox: (kind: InboxKind, email: string) => void;
  onBack?: () => void;
}

export function EmailForm({
  initialMode = 'signUp',
  initialEmail = '',
  onSignedIn,
  onInbox,
  onBack,
}: EmailFormProps) {
  const { t } = useTranslation('auth');
  const { space } = useTheme();
  const [mode, setMode] = useState<EmailMode>(initialMode);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState({ email: false, password: false });
  const [busy, setBusy] = useState<'submit' | 'magic' | null>(null);
  const [error, setError] = useState<AuthErrorCode | null>(null);

  const emailOk = isValidEmail(email);
  const pwIssue = mode === 'signUp' ? passwordIssue(password) : null;
  const pwOk = mode === 'forgot' || (mode === 'signUp' ? pwIssue === null : password.length > 0);
  const canSubmit = emailOk && pwOk && busy === null;

  const emailError = touched.email && !emailOk ? t('email.invalidEmail') : null;
  const pwError =
    mode === 'signUp' && touched.password && pwIssue
      ? pwIssue.key === 'passwordShort'
        ? t('email.passwordShort', { count: pwIssue.count })
        : t('email.passwordWeak')
      : null;
  const pwHint =
    mode === 'signUp'
      ? password.length > 0 && !pwIssue
        ? t('email.passwordOk')
        : t('email.passwordHint')
      : undefined;

  const switchMode = (m: EmailMode) => {
    setMode(m);
    setError(null);
    setTouched({ email: touched.email, password: false });
  };

  async function submit() {
    setTouched({ email: true, password: true });
    if (!emailOk || !pwOk) return;
    setBusy('submit');
    setError(null);
    const auth = getAuthService();
    try {
      if (mode === 'signUp') {
        const r = await auth.signUpWithEmail(email, password);
        if (r.needsVerification) onInbox('signUp', email.trim());
        else onSignedIn();
      } else if (mode === 'signIn') {
        await auth.signInWithEmail(email, password);
        onSignedIn();
      } else {
        await auth.sendPasswordReset(email);
        onInbox('reset', email.trim());
      }
    } catch (e) {
      const err = toAuthError(e);
      if (err.code === 'emailNotConfirmed') {
        onInbox('signUp', email.trim());
        return;
      }
      setError(err.code);
    } finally {
      setBusy(null);
    }
  }

  async function magic() {
    setTouched((s) => ({ ...s, email: true }));
    if (!emailOk) return;
    setBusy('magic');
    setError(null);
    try {
      await getAuthService().sendMagicLink(email);
      onInbox('magic', email.trim());
    } catch (e) {
      setError(toAuthError(e).code);
    } finally {
      setBusy(null);
    }
  }

  const title =
    mode === 'signUp'
      ? t('email.titleSignUp')
      : mode === 'signIn'
        ? t('email.titleSignIn')
        : t('forgot.title');
  const submitLabel =
    mode === 'signUp'
      ? t('email.submitSignUp')
      : mode === 'signIn'
        ? t('email.submitSignIn')
        : t('forgot.submit');

  return (
    <View style={{ gap: space(3) }} testID="auth-email-form">
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
      {mode === 'forgot' ? <Text color="textDim">{t('forgot.message')}</Text> : null}
      <TextField
        label={t('email.email')}
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setError(null);
        }}
        onBlur={() => setTouched((s) => ({ ...s, email: email.length > 0 || s.email }))}
        error={emailError}
        keyboardType="default"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType={mode === 'forgot' ? 'send' : 'next'}
        testID="auth-email-input"
      />
      {mode !== 'forgot' ? (
        <PasswordField
          label={t('email.password')}
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            setError(null);
            if (v.length >= 8) setTouched((s) => ({ ...s, password: true }));
          }}
          onBlur={() => setTouched((s) => ({ ...s, password: password.length > 0 || s.password }))}
          error={pwError}
          hint={pwHint}
          autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
          textContentType={mode === 'signUp' ? 'newPassword' : 'password'}
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
          testID="auth-password-input"
        />
      ) : null}
      <AuthErrorBanner code={error} />
      <Button
        label={submitLabel}
        size="lg"
        block
        loading={busy === 'submit'}
        disabled={!canSubmit}
        onPress={() => void submit()}
        testID="auth-email-submit"
      />
      {mode === 'signIn' ? (
        <>
          <Button
            label={t('email.forgot')}
            variant="ghost"
            block
            onPress={() => switchMode('forgot')}
            testID="auth-email-forgot"
          />
          <Button
            label={t('email.magic')}
            variant="ghost"
            block
            loading={busy === 'magic'}
            disabled={busy !== null}
            onPress={() => void magic()}
            testID="auth-email-magic"
          />
        </>
      ) : null}
      <Button
        label={mode === 'signUp' ? t('email.toSignIn') : t('email.toSignUp')}
        variant="secondary"
        block
        onPress={() => switchMode(mode === 'signUp' ? 'signIn' : 'signUp')}
        testID="auth-email-switch"
      />
      {onBack ? (
        <Button
          label={t('email.back')}
          variant="ghost"
          block
          onPress={onBack}
          testID="auth-email-back"
        />
      ) : null}
    </View>
  );
}
