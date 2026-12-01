/**
 * Pseudonym + "public profile" switch (account screen). Privacy by default: no pseudonym, private
 * profile; leaderboards only ever show the pseudonym and the times (DATA_MODEL A7).
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, ListItem, Sheet, Text, TextField, Toggle, useTheme, useToast } from '@/design';
import { CloudError, getCloudApi, toCloudError, type MyProfile } from '@/services/cloud';

export const USERNAME_RE = /^[A-Za-z0-9_.-]{3,20}$/;

export function PublicProfile() {
  const api = getCloudApi();
  if (!api) return null;
  return <PublicProfileInner />;
}

function PublicProfileInner() {
  const { t } = useTranslation('cloud');
  const { space } = useTheme();
  const toast = useToast();
  const [me, setMe] = useState<MyProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getCloudApi()!
      .profile.getMine()
      .then((p) => alive && setMe(p))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const explain = (e: unknown) => t(`errors.${toCloudError(e).code}`);

  async function save() {
    const name = draft.trim();
    if (!USERNAME_RE.test(name)) {
      setError(t('errors.invalid_username'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await getCloudApi()!.profile.setUsername(name);
      setMe((m) => ({
        username: saved,
        isPublic: m?.isPublic ?? false,
        avatarPath: m?.avatarPath ?? null,
      }));
      setEditing(false);
      toast.show({ message: t('profile.saved'), tone: 'success' });
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  async function togglePublic(on: boolean) {
    if (!me) return;
    const before = me;
    setMe({ ...me, isPublic: on });
    try {
      await getCloudApi()!.profile.setPublic(on);
    } catch (e) {
      setMe(before);
      toast.show({ message: explain(e), tone: 'danger' });
    }
  }

  if (failed) {
    return (
      <ListItem
        title={t('profile.title')}
        subtitle={t('profile.loadFailed')}
        icon="warning"
        testID="account-profile-failed"
      />
    );
  }
  if (!me) return null;
  return (
    <>
      <ListItem
        title={t('profile.username')}
        subtitle={me.username ?? t('profile.none')}
        icon="edit"
        chevron
        onPress={() => {
          setDraft(me.username ?? '');
          setError(null);
          setEditing(true);
        }}
        testID="account-username"
      />
      <Toggle
        label={t('profile.public')}
        value={me.isPublic}
        disabled={!me.username}
        onValueChange={(v) => void togglePublic(v)}
        testID="account-public-toggle"
      />
      <Text color="textDim">
        {me.username ? t('profile.publicHint') : t('profile.needUsername')}
      </Text>
      <Sheet
        visible={editing}
        onClose={() => setEditing(false)}
        title={t('profile.edit')}
        testID="account-username-sheet"
      >
        <View style={{ gap: space(3) }}>
          <TextField
            label={t('profile.username')}
            value={draft}
            onChangeText={setDraft}
            hint={t('profile.hint')}
            error={error}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={20}
            testID="account-username-input"
          />
          <Button
            label={t('profile.save')}
            block
            loading={busy}
            onPress={() => void save()}
            testID="account-username-save"
          />
          <Button
            label={t('profile.cancel')}
            variant="ghost"
            block
            onPress={() => setEditing(false)}
            testID="account-username-cancel"
          />
        </View>
      </Sheet>
    </>
  );
}

export { CloudError };
