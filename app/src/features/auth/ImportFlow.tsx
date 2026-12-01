/**
 * Import of the sessions recorded before the account existed. Skeleton while counting, one
 * primary action, animated progress (count + bar + what is being sent), resumable on failure.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AnimatedNumber, Button, Icon, SegmentedGauge, Skeleton, Text, useTheme } from '@/design';
import type { ImportProgress } from '@/services/contracts';
import { getSyncService } from '@/services/sync';

type Phase =
  | { name: 'loading' }
  | { name: 'ready'; sessions: number; tracks: number }
  | { name: 'running'; progress: ImportProgress }
  | { name: 'done'; sessions: number }
  | { name: 'error'; progress: ImportProgress | null };

export function ImportFlow({ onFinish }: { onFinish: () => void }) {
  const { t } = useTranslation('auth');
  const { space, radius } = useTheme();
  const [phase, setPhase] = useState<Phase>({ name: 'loading' });

  useEffect(() => {
    let alive = true;
    void getSyncService()
      .localOnlyCount()
      .then((c) => alive && setPhase({ name: 'ready', ...c }))
      .catch(() => alive && setPhase({ name: 'ready', sessions: 0, tracks: 0 }));
    return () => {
      alive = false;
    };
  }, []);

  async function start() {
    let last: ImportProgress = { done: 0, total: 1 };
    setPhase({ name: 'running', progress: last });
    try {
      const r = await getSyncService().importLocal((p) => {
        last = p;
        setPhase({ name: 'running', progress: p });
      });
      setPhase({ name: 'done', sessions: r.sessions });
    } catch {
      setPhase({ name: 'error', progress: last });
    }
  }

  if (phase.name === 'loading') {
    return (
      <View style={{ gap: space(3) }} testID="import-loading">
        <Skeleton height={28} width="60%" />
        <Skeleton height={20} />
        <Skeleton height={20} width="80%" />
        <Skeleton height={52} radius={radius.md} />
      </View>
    );
  }

  if (phase.name === 'ready') {
    if (phase.sessions === 0 && phase.tracks === 0) {
      return (
        <View style={{ gap: space(3) }} testID="import-nothing">
          <Text>{t('import.nothing')}</Text>
          <Button
            label={t('import.finish')}
            size="lg"
            block
            onPress={onFinish}
            testID="import-finish"
          />
        </View>
      );
    }
    return (
      <View style={{ gap: space(3), alignItems: 'center' }} testID="import-ready">
        <Icon name="import" size={48} color="accent" />
        <Text variant="title" align="center" accessibilityRole="header">
          {t('import.message', { count: phase.sessions })}
        </Text>
        {phase.tracks > 0 ? (
          <Text color="textDim" align="center">
            {t('import.tracks', { count: phase.tracks })}
          </Text>
        ) : null}
        <Text color="textDim" variant="caption" align="center">
          {t('import.hint')}
        </Text>
        <Button
          label={t('import.start')}
          icon="export"
          size="lg"
          block
          onPress={() => void start()}
          testID="import-start"
        />
        <Button
          label={t('import.later')}
          variant="secondary"
          block
          onPress={onFinish}
          testID="import-later"
        />
      </View>
    );
  }

  if (phase.name === 'done') {
    return (
      <View style={{ gap: space(3), alignItems: 'stretch' }} testID="import-done">
        <View style={{ alignItems: 'center' }}>
          <Icon name="check" size={56} color="faster" />
        </View>
        <Text variant="title" align="center" accessibilityRole="header">
          {t('import.done')}
        </Text>
        <Text align="center">{t('import.doneMessage', { count: phase.sessions })}</Text>
        <Button
          label={t('import.finish')}
          size="lg"
          block
          onPress={onFinish}
          testID="import-finish"
        />
      </View>
    );
  }

  const p = phase.progress ?? { done: 0, total: 1 };
  const pct = p.total > 0 ? Math.min(1, p.done / p.total) : 0;
  const current =
    phase.name === 'running' && p.current
      ? t(`import.current.${p.current.entity}`, { label: p.current.label })
      : '';
  return (
    <View
      style={{ gap: space(3) }}
      testID={phase.name === 'error' ? 'import-error' : 'import-running'}
    >
      <Text variant="label" color="textDim">
        {t('import.progress')}
      </Text>
      <View
        style={{ flexDirection: 'row', alignItems: 'baseline', gap: space(2) }}
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: p.total, now: p.done }}
      >
        <AnimatedNumber
          value={p.done}
          format={(n) => String(Math.round(n))}
          variant="numericL"
          testID="import-done-count"
        />
        <Text color="textDim">{t('import.of', { total: p.total })}</Text>
      </View>
      <SegmentedGauge
        value={pct}
        segments={16}
        stretch
        height={16}
        tone={phase.name === 'error' ? 'fair' : 'accent'}
        accessibilityLabel={t('import.progress')}
        valueText={`${p.done} ${t('import.of', { total: p.total })}`}
      />
      {phase.name === 'running' ? (
        current ? (
          <Text color="textDim" numberOfLines={1} testID="import-current">
            {current}
          </Text>
        ) : (
          <Skeleton height={18} width="50%" />
        )
      ) : (
        <>
          <Text>{t('import.failed')}</Text>
          <Button
            label={t('import.retry')}
            size="lg"
            block
            onPress={() => void start()}
            testID="import-retry"
          />
          <Button
            label={t('import.later')}
            variant="ghost"
            block
            onPress={onFinish}
            testID="import-later"
          />
        </>
      )}
    </View>
  );
}
