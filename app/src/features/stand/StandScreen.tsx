/** "Stand": share my session (code + link) or join someone's stand. */
import { useState } from 'react';
import { Share, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { CODE_RE, normalizeCode } from '@chrono/stand-protocol';

import {
  Button,
  Card,
  EmptyState,
  Screen,
  SectionHeader,
  Text,
  TextField,
  useTheme,
  useToast,
} from '@/design';
import { useAuthState } from '@/services/auth';
import { getCloudApi, toCloudError } from '@/services/cloud';
import { getSharing, useSharingState } from '@/services/stand';

export const standLink = (code: string) => `chronokart://stand/join?code=${code}`;

export function StandScreen() {
  const { t } = useTranslation(['cloud', 'auth']);
  const { space } = useTheme();
  const toast = useToast();
  const auth = useAuthState();
  const sharing = useSharingState();
  const [code, setCode] = useState('');
  const [starting, setStarting] = useState(false);

  if (!getCloudApi() || auth.status !== 'signedIn') {
    return (
      <Screen scroll testID="stand-screen">
        <EmptyState
          title={t('cloud:stand.title')}
          message={t('auth:account.signedOutMessage')}
          action={{ label: t('auth:account.cta'), onPress: () => router.push('/account') }}
        />
      </Screen>
    );
  }

  async function start() {
    setStarting(true);
    try {
      await getSharing().start();
    } catch (e) {
      const c = toCloudError(e).code;
      toast.show({ message: t(`cloud:errors.${c}`), tone: 'danger' });
    } finally {
      setStarting(false);
    }
  }

  const normalized = normalizeCode(code);
  const codeOk = CODE_RE.test(normalized);

  return (
    <Screen scroll testID="stand-screen">
      <SectionHeader title={t('cloud:stand.shareTitle')} />
      <Card>
        <Text color="textDim">{t('cloud:stand.shareHint')}</Text>
        {sharing.status === 'on' && sharing.code ? (
          <View style={{ gap: space(3) }}>
            <Text variant="caption" color="textDim">
              {t('cloud:stand.code')}
            </Text>
            <Text variant="numericL" testID="stand-code" selectable>
              {sharing.code}
            </Text>
            <Text color="textDim">{t('cloud:stand.codeHint')}</Text>
            <Text
              color={sharing.connection === 'connected' ? 'text' : 'warning'}
              testID="stand-connection"
            >
              {t(`cloud:stand.connection.${sharing.connection}`)}
            </Text>
            <Button
              label={t('cloud:stand.share')}
              block
              onPress={() =>
                void Share.share({
                  message: t('cloud:stand.shareMessage', {
                    code: sharing.code,
                    link: standLink(sharing.code!),
                  }),
                })
              }
              testID="stand-share"
            />
            <Button
              label={t('cloud:stand.stop')}
              variant="secondary"
              block
              onPress={() => void getSharing().stop()}
              testID="stand-stop"
            />
          </View>
        ) : (
          <Button
            label={t('cloud:stand.start')}
            block
            loading={starting || sharing.status === 'starting'}
            onPress={() => void start()}
            testID="stand-start"
          />
        )}
      </Card>

      <SectionHeader title={t('cloud:stand.joinTitle')} />
      <Card>
        <Text color="textDim">{t('cloud:stand.joinHint')}</Text>
        <TextField
          label={t('cloud:stand.codeLabel')}
          value={code}
          onChangeText={(v) => setCode(v.toUpperCase().slice(0, 7))}
          autoCapitalize="characters"
          autoCorrect={false}
          testID="stand-code-input"
        />
        <Button
          label={t('cloud:stand.join')}
          block
          disabled={!codeOk}
          onPress={() => router.push({ pathname: '/stand/watch', params: { code: normalized } })}
          testID="stand-join"
        />
      </Card>
    </Screen>
  );
}
