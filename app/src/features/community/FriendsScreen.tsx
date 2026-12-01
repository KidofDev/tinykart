/**
 * Friends: add by pseudonym (public profiles only), answer requests, remove, block. The server never
 * reveals whether a refusal comes from a block: `not_found` covers unknown, private and blocked.
 */
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  Button,
  Card,
  EmptyState,
  ListItem,
  Screen,
  SectionHeader,
  Skeleton,
  Text,
  TextField,
  useTheme,
  useToast,
} from '@/design';
import { getCloudApi, toCloudError, type Friend } from '@/services/cloud';

export function FriendsScreen() {
  const { t } = useTranslation('cloud');
  const { space } = useTheme();
  const toast = useToast();
  const [list, setList] = useState<Friend[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      setList(await getCloudApi()!.friends.list());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    const api = getCloudApi();
    if (!api) return;
    let alive = true;
    api.friends
      .list()
      .then((l) => alive && setList(l))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  async function act(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.show({ message: ok, tone: 'success' });
      await reload();
    } catch (e) {
      toast.show({ message: t(`errors.${toCloudError(e).code}`), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  const api = getCloudApi();
  if (!api) return null;
  const incoming = (list ?? []).filter((f) => f.status === 'pending' && f.direction === 'incoming');
  const outgoing = (list ?? []).filter((f) => f.status === 'pending' && f.direction !== 'incoming');
  const accepted = (list ?? []).filter((f) => f.status === 'accepted');
  const blocked = (list ?? []).filter((f) => f.status === 'blocked');

  return (
    <Screen scroll testID="friends-screen">
      <View style={{ gap: space(3) }}>
        <SectionHeader title={t('friends.add')} />
        <TextField
          label={t('friends.addPlaceholder')}
          value={name}
          onChangeText={setName}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={20}
          testID="friends-name"
        />
        <Button
          label={t('friends.addButton')}
          block
          loading={busy}
          disabled={name.trim().length < 3}
          onPress={() =>
            void act(async () => {
              const r = await api.friends.request(name.trim());
              setName('');
              return r;
            }, t('friends.sent'))
          }
          testID="friends-add"
        />

        {failed ? (
          <Text color="danger" testID="friends-error">
            {t('errors.network')}
          </Text>
        ) : list === null ? (
          <Skeleton height={100} />
        ) : list.length === 0 ? (
          <EmptyState title={t('friends.title')} message={t('friends.empty')} />
        ) : null}

        {incoming.length > 0 ? <SectionHeader title={t('friends.incoming')} /> : null}
        {incoming.map((f) => (
          <Card key={f.userId}>
            <ListItem title={f.username ?? '?'} testID={`friend-in-${f.username}`} />
            <View style={{ flexDirection: 'row', gap: space(2) }}>
              <Button
                label={t('friends.accept')}
                onPress={() =>
                  void act(() => api.friends.respond(f.userId, true), t('friends.nowFriends'))
                }
                testID={`friend-accept-${f.username}`}
              />
              <Button
                label={t('friends.decline')}
                variant="ghost"
                onPress={() => void act(() => api.friends.respond(f.userId, false))}
                testID={`friend-decline-${f.username}`}
              />
              <Button
                label={t('friends.block')}
                variant="ghost"
                onPress={() => void act(() => api.friends.block(f.userId))}
              />
            </View>
          </Card>
        ))}

        {accepted.length > 0 ? <SectionHeader title={t('friends.accepted')} /> : null}
        {accepted.map((f) => (
          <Card key={f.userId}>
            <ListItem
              title={f.username ?? '?'}
              icon="check"
              iconColor="accent"
              testID={`friend-${f.username}`}
            />
            <View style={{ flexDirection: 'row', gap: space(2) }}>
              <Button
                label={t('friends.remove')}
                variant="ghost"
                onPress={() => void act(() => api.friends.remove(f.userId))}
                testID={`friend-remove-${f.username}`}
              />
              <Button
                label={t('friends.block')}
                variant="ghost"
                onPress={() => void act(() => api.friends.block(f.userId))}
              />
            </View>
          </Card>
        ))}

        {outgoing.length > 0 ? <SectionHeader title={t('friends.outgoing')} /> : null}
        {outgoing.map((f) => (
          <ListItem
            key={f.userId}
            title={f.username ?? '?'}
            value={t('friends.cancel')}
            onPress={() => void act(() => api.friends.remove(f.userId))}
            testID={`friend-out-${f.username}`}
          />
        ))}

        {blocked.length > 0 ? <SectionHeader title={t('friends.blocked')} /> : null}
        {blocked.map((f) => (
          <ListItem
            key={f.userId}
            title={f.username ?? '?'}
            value={t('friends.unblock')}
            onPress={() => void act(() => api.friends.unblock(f.userId))}
            testID={`friend-blocked-${f.username}`}
          />
        ))}
      </View>
    </Screen>
  );
}
