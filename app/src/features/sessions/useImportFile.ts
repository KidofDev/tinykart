import { useCallback } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useServices } from '@/features/common/hooks';
import { pickAndImport } from '@/features/share/actions';

/** Returns an action that imports a file and opens the imported session. */
export function useImportFile(): () => Promise<boolean> {
  const { t } = useTranslation('sessions');
  const s = useServices();
  return useCallback(async () => {
    const res = await pickAndImport(s);
    if (!res) return false;
    if (!res.ok) {
      Alert.alert(
        t('import.errorTitle'),
        t(`import.errors.${res.error}`, t('import.errors.invalid')),
      );
      return false;
    }
    if (res.value) router.push(`/session/${res.value}`);
    else Alert.alert(t('import.doneTitle'), t('import.backupRestored'));
    return true;
  }, [s, t]);
}
