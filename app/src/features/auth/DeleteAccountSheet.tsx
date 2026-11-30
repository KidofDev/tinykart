/**
 * Account deletion: irreversible, so (unlike everywhere else) an explicit confirmation — the
 * user types SUPPRIMER / DELETE. Local sessions stay on the phone.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Sheet, Text, TextField, useTheme } from '@/design';
import { getAuthService, toAuthError } from '@/services/auth';
import type { AuthErrorCode } from '@/services/contracts';

import { AuthErrorBanner } from './parts';

export function confirmWordMatches(typed: string, word: string): boolean {
  return typed.trim().toLocaleUpperCase() === word.toLocaleUpperCase();
}

export function DeleteAccountSheet({
  visible,
  onClose,
  onDeleted,
}: {
  visible: boolean;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation('auth');
  const { space } = useTheme();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthErrorCode | null>(null);
  const word = t('delete.word');
  const ok = confirmWordMatches(typed, word);

  const close = () => {
    setTyped('');
    setError(null);
    onClose();
  };

  async function confirm() {
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await getAuthService().deleteAccount();
      setTyped('');
      onDeleted();
    } catch (e) {
      setError(toAuthError(e).code);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={t('delete.title')}
      testID="account-delete-sheet"
    >
      <View style={{ gap: space(3) }}>
        <Text>{t('delete.message')}</Text>
        <Text color="textDim">{t('delete.local')}</Text>
        <TextField
          label={t('delete.typeToConfirm', { word })}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          autoCorrect={false}
          testID="account-delete-input"
        />
        <AuthErrorBanner code={error} />
        <Button
          label={t('delete.confirm')}
          variant="danger"
          size="lg"
          block
          disabled={!ok}
          loading={busy}
          haptic="warning"
          onPress={() => void confirm()}
          testID="account-delete-confirm"
        />
        <Button
          label={t('delete.cancel')}
          variant="ghost"
          block
          onPress={close}
          testID="account-delete-cancel"
        />
      </View>
    </Sheet>
  );
}
