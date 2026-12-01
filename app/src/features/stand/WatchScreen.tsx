/**
 * Stand screen (guest): the pilot's lap, last and best lap in big figures, the lap list, and the
 * signal buttons. Values dim and a notice appears 6 s after the last `state`; a signal is limited to
 * one every 2 s and shows "received" once the pilot's phone acknowledged it.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { MAX_TEXT_CHARS, type Command } from '@chrono/stand-protocol';

import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ListItem,
  Metric,
  Screen,
  Skeleton,
  Text,
  TextField,
  useTheme,
} from '@/design';
import { delta, lap } from '@/features/common/format';
import { getCloudApi, toCloudError, type JoinedStand } from '@/services/cloud';
import { createGuestFor, type GuestView, type StandGuest } from '@/services/stand';

const QUICK: Command[] = ['BOX', 'PLUS2', 'PUSH', 'SLOW', 'OK', 'LAST'];

type Phase = 'joining' | 'invalid' | 'error' | 'ready';

export function WatchScreen({ code }: { code: string }) {
  const { t } = useTranslation('cloud');
  const { space } = useTheme();
  const [phase, setPhase] = useState<Phase>('joining');
  const [errorKey, setErrorKey] = useState('unknown');
  const [joined, setJoined] = useState<JoinedStand | null>(null);
  const [guest, setGuest] = useState<StandGuest | null>(null);
  const [view, setView] = useState<GuestView | null>(null);
  const [text, setText] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    let g: StandGuest | null = null;
    let off: (() => void) | null = null;
    let standId: string | null = null;
    const api = getCloudApi();
    if (!api) return;
    api.stand
      .join(code)
      .then((j) => {
        if (!alive) {
          if (j) void api.stand.leave(j.id).catch(() => {});
          return;
        }
        if (!j) {
          setPhase('invalid');
          return;
        }
        standId = j.id;
        g = createGuestFor(j.topic).guest;
        off = g.subscribe((v) => setView(v));
        g.start();
        setJoined(j);
        setGuest(g);
        setView(g.getView());
        setPhase('ready');
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setErrorKey(toCloudError(e).code);
        setPhase('error');
      });
    return () => {
      alive = false;
      off?.();
      g?.stop();
      if (standId) void api.stand.leave(standId).catch(() => {});
    };
  }, [code]);

  // one re-render per second: staleness, the running lap clock and the send cooldown
  useEffect(() => {
    const h = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(h);
  }, []);

  if (phase === 'joining') {
    return (
      <Screen testID="stand-watch">
        <Skeleton height={120} />
      </Screen>
    );
  }
  if (phase === 'invalid' || phase === 'error' || !guest || !view) {
    return (
      <Screen testID="stand-watch">
        <EmptyState
          title={t('stand.joinTitle')}
          message={phase === 'invalid' ? t('stand.invalidCode') : t(`errors.${errorKey}`)}
          action={{ label: t('stand.leave'), onPress: () => router.back() }}
        />
      </Screen>
    );
  }

  const st = view.state;
  const stale = guest.isStale();
  const cooling = guest.cooldownMs() > 0;
  const running = st?.run === 1 && !stale && view.lastStateAt != null;
  const el = st ? st.el + (running ? Math.max(0, nowMs - (view.lastStateAt ?? nowMs)) : 0) : null;
  const dim = stale || view.ended;
  const connected = view.connection === 'connected';

  return (
    <Screen scroll testID="stand-watch">
      <View style={{ gap: space(3) }}>
        <Text variant="caption" color="textDim">
          {[joined?.ownerUsername, joined?.trackName].filter(Boolean).join(' · ')}
        </Text>
        {view.unverified ? (
          <Badge label={t('stand.unverified')} tone="danger" testID="stand-unverified" />
        ) : null}
        {view.ended ? (
          <Badge label={t('stand.ended')} tone="warning" testID="stand-ended" />
        ) : stale ? (
          <Badge
            label={st ? t('stand.stale') : t('stand.waiting')}
            tone="warning"
            testID="stand-stale"
          />
        ) : (
          <Badge label={st?.run ? t('stand.onTrack') : t('stand.stopped')} tone="faster" />
        )}
        <Card style={{ opacity: dim ? 0.5 : 1 }}>
          <Metric
            label={st ? t('stand.lap', { n: st.n }) : t('stand.live')}
            value={lap(el)}
            size="L"
            testID="stand-clock"
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Metric
              label={t('stand.last')}
              value={lap(st?.last ?? null)}
              size="M"
              testID="stand-last"
            />
            <Metric
              label={t('stand.best')}
              value={lap(st?.best ?? null)}
              size="M"
              testID="stand-best"
            />
          </View>
        </Card>

        <Text variant="headline">{t('stand.send')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {QUICK.map((c) => (
            <Chip
              key={c}
              label={t(`stand.commands.${c}`)}
              disabled={cooling || !connected}
              onPress={() => guest.send(c)}
              testID={`stand-cmd-${c}`}
            />
          ))}
        </View>
        <TextField
          label={t('stand.textLabel')}
          value={text}
          onChangeText={(v) => setText([...v].slice(0, MAX_TEXT_CHARS).join(''))}
          maxLength={MAX_TEXT_CHARS}
          testID="stand-text"
        />
        <Button
          label={cooling ? t('stand.wait') : t('stand.sendText')}
          variant="secondary"
          block
          disabled={cooling || text.trim().length === 0 || !connected}
          onPress={() => {
            if (guest.send('TXT', text.trim())) setText('');
          }}
          testID="stand-send-text"
        />
        {view.commands.map((c) => (
          <ListItem
            key={c.id}
            title={c.c === 'TXT' ? (c.t ?? '') : t(`stand.commands.${c.c}`)}
            value={t(`stand.status.${c.status}`)}
            icon={c.status === 'failed' ? 'warning' : c.status === 'acked' ? 'check' : 'chrono'}
            iconColor={c.status === 'failed' ? 'danger' : 'textDim'}
            testID={`stand-sent-${c.id}`}
          />
        ))}

        {view.laps.length > 0 ? <Text variant="headline">{t('stand.laps')}</Text> : null}
        {view.laps.map((l) => (
          <ListItem
            key={l.n}
            title={t('stand.lap', { n: l.n })}
            subtitle={l.d == null ? undefined : delta(l.d)}
            value={lap(l.ms)}
            icon={l.b ? 'check' : undefined}
            iconColor="accent"
            testID={`stand-lap-${l.n}`}
          />
        ))}
        <Button
          label={t('stand.leave')}
          variant="ghost"
          block
          onPress={() => router.back()}
          testID="stand-leave"
        />
      </View>
    </Screen>
  );
}
