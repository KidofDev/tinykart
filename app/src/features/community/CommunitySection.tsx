/** Settings block "Community": friends and pit stand. Signed-in accounts only, hidden offline. */
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Card, ListItem, SectionHeader } from '@/design';
import { useAuthState } from '@/services/auth';
import { getCloudApi } from '@/services/cloud';

export function CommunitySection() {
  const { t } = useTranslation('cloud');
  const auth = useAuthState();
  if (!getCloudApi() || auth.status !== 'signedIn') return null;
  return (
    <>
      <SectionHeader title={t('community.title')} />
      <Card testID="community-section">
        <ListItem
          title={t('community.friends')}
          subtitle={t('community.friendsHint')}
          icon="chrono"
          chevron
          onPress={() => router.push('/friends')}
          testID="community-friends"
        />
        <ListItem
          title={t('community.stand')}
          subtitle={t('community.standHint')}
          icon="flag"
          chevron
          onPress={() => router.push('/stand')}
          testID="community-stand"
        />
      </Card>
    </>
  );
}
