/**
 * The account chooser, reused by onboarding step 2 and Settings → Account (`app/account`).
 * Google (native sheet) · Apple (iOS, official button) · e-mail · continue without account
 * (onboarding only). The props are the contract (lead): keep them.
 */
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Text, useTheme } from '@/design';
import {
  clearPendingVerification,
  getAuthService,
  isGoogleSignInAvailable,
  toAuthError,
  useAuthState,
} from '@/services/auth';
import type { AuthErrorCode } from '@/services/contracts';

import { CheckInbox } from './CheckInbox';
import { EmailForm, type InboxKind } from './EmailForm';
import { AuthErrorBanner } from './parts';

export interface AuthPanelProps {
  /** where the panel is shown: wording and the "continue without account" button differ */
  context: 'onboarding' | 'settings';
  /** signedIn: a session exists; skipped: the user chose to continue without an account */
  onDone: (result: 'signedIn' | 'skipped') => void;
  testID?: string;
}

type View_ =
  { name: 'choose' } | { name: 'email' } | { name: 'inbox'; kind: InboxKind; email: string };

interface AppleButtonProps {
  onPress: () => void;
  buttonType: number;
  buttonStyle: number;
  cornerRadius?: number;
  style?: object;
}
interface AppleModule {
  Button: ComponentType<AppleButtonProps>;
  type: number;
  white: number;
  black: number;
}

/** Official Apple button, loaded only on iOS when Sign in with Apple is available. */
function useAppleButton(): AppleModule | null {
  const [mod, setMod] = useState<AppleModule | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let alive = true;
    void (async () => {
      if (!(await getAuthService().isAppleAvailable())) return;
      const A = await import('expo-apple-authentication');
      if (!alive) return;
      setMod({
        Button: A.AppleAuthenticationButton as unknown as ComponentType<AppleButtonProps>,
        type: A.AppleAuthenticationButtonType.CONTINUE,
        white: A.AppleAuthenticationButtonStyle.WHITE,
        black: A.AppleAuthenticationButtonStyle.BLACK,
      });
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return mod;
}

export function AuthPanel({ context, onDone, testID }: AuthPanelProps) {
  const { t } = useTranslation('auth');
  const theme = useTheme();
  const { space, radius } = theme;
  const state = useAuthState();
  const configured = getAuthService().configured;
  const [view, setView] = useState<View_>(() =>
    state.status === 'pendingVerification'
      ? { name: 'inbox', kind: 'signUp', email: state.email }
      : { name: 'choose' },
  );
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null);
  const [error, setError] = useState<AuthErrorCode | null>(null);
  const apple = useAppleButton();
  const done = useRef(false);

  const finish = (r: 'signedIn' | 'skipped') => {
    if (done.current) return;
    done.current = true;
    onDone(r);
  };

  // A verification / magic link opened while this panel is visible signs the user in.
  useEffect(() => {
    if (state.status === 'signedIn') finish('signedIn');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  async function provider(kind: 'google' | 'apple') {
    setBusy(kind);
    setError(null);
    try {
      const auth = getAuthService();
      if (kind === 'google') await auth.signInWithGoogle();
      else await auth.signInWithApple();
      finish('signedIn');
    } catch (e) {
      setError(toAuthError(e).code);
    } finally {
      setBusy(null);
    }
  }

  const skip =
    context === 'onboarding' ? (
      <View style={{ gap: space(1) }}>
        <Button
          label={t('panel.skip')}
          variant="ghost"
          block
          onPress={() => finish('skipped')}
          testID="auth-skip"
        />
        <Text variant="caption" color="textDim" align="center">
          {t('panel.skipHint')}
        </Text>
      </View>
    ) : null;

  if (!configured) {
    return (
      <View style={{ gap: space(3) }} testID={testID ?? 'auth-panel'}>
        <Text color="textDim">{t('panel.unavailable')}</Text>
        {context === 'onboarding' ? (
          <Button
            label={t('panel.skip')}
            size="lg"
            block
            onPress={() => finish('skipped')}
            testID="auth-skip"
          />
        ) : null}
      </View>
    );
  }

  if (view.name === 'inbox') {
    return (
      <View testID={testID ?? 'auth-panel'}>
        <CheckInbox
          kind={view.kind}
          email={view.email}
          onChangeAddress={() => {
            clearPendingVerification();
            setView({ name: 'email' });
          }}
        />
      </View>
    );
  }

  if (view.name === 'email') {
    return (
      <View style={{ gap: space(3) }} testID={testID ?? 'auth-panel'}>
        <EmailForm
          onSignedIn={() => finish('signedIn')}
          onInbox={(kind, email) => setView({ name: 'inbox', kind, email })}
          onBack={() => setView({ name: 'choose' })}
        />
        {skip}
      </View>
    );
  }

  const google = isGoogleSignInAvailable();
  return (
    <View style={{ gap: space(3) }} testID={testID ?? 'auth-panel'}>
      <Text variant="title" accessibilityRole="header">
        {context === 'onboarding' ? t('panel.title') : t('panel.titleSettings')}
      </Text>
      <Text color="textDim">{t('panel.subtitle')}</Text>
      <AuthErrorBanner code={error} />
      {google ? (
        <Button
          label={t('panel.google')}
          variant="secondary"
          size="lg"
          block
          loading={busy === 'google'}
          disabled={busy !== null}
          onPress={() => void provider('google')}
          testID="auth-google"
        />
      ) : null}
      {apple ? (
        <View
          accessibilityRole="button"
          accessibilityLabel={t('panel.apple')}
          testID="auth-apple"
          style={{ opacity: busy !== null ? 0.5 : 1 }}
          pointerEvents={busy !== null ? 'none' : 'auto'}
        >
          <apple.Button
            onPress={() => void provider('apple')}
            buttonType={apple.type}
            buttonStyle={theme.scheme === 'dark' ? apple.white : apple.black}
            cornerRadius={radius.md}
            style={{ height: 52, width: '100%' }}
          />
        </View>
      ) : null}
      <Button
        label={t('panel.email')}
        icon="chevronRight"
        variant={google || apple ? 'secondary' : 'primary'}
        size="lg"
        block
        disabled={busy !== null}
        onPress={() => setView({ name: 'email' })}
        testID="auth-email"
      />
      <Text variant="caption" color="textDim">
        {t('panel.privacy')}
      </Text>
      {skip}
    </View>
  );
}
