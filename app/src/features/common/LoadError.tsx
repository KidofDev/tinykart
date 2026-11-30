/** Data could not be read: cause + fix + retry, instead of a blank screen. */
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/design';

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation('common');
  return (
    <EmptyState
      icon="warning"
      title={t('common:loadError.title')}
      message={t('common:loadError.message')}
      action={{ label: t('common:actions.retry'), onPress: onRetry }}
    />
  );
}
