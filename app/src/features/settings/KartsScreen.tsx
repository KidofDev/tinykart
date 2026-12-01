/** Karts CRUD (chassis, engine, notes) + the active kart used for new sessions. */
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Kart } from '@chrono/timing-core';

import {
  Button,
  EmptyState,
  IconButton,
  ListItem,
  Screen,
  Sheet,
  Text,
  TextField,
  useTheme,
} from '@/design';
import { RentalKartFields, type RentalValue } from '@/features/community/RentalKartFields';
import { useFocusData, useServices, useSettings } from '@/features/common/hooks';
import { useHidden, useUndoableDelete } from '@/features/common/pendingDeletes';
import { ListSkeleton } from '@/features/common/Skeletons';

export function KartsScreen() {
  const { t } = useTranslation('settings');
  const theme = useTheme();
  const s = useServices();
  const [settings, update] = useSettings();
  const { data, loading, reload } = useFocusData(() => s.repos.karts.list());
  const undoableDelete = useUndoableDelete();
  const kartHidden = useHidden('kart');
  const [editing, setEditing] = useState<Kart | null>(null);
  const [name, setName] = useState('');
  const [chassis, setChassis] = useState('');
  const [engine, setEngine] = useState('');
  const [notes, setNotes] = useState('');
  const [rental, setRental] = useState<RentalValue>({
    rental: false,
    number: '',
    centerTrackId: null,
  });

  const open = (k: Kart | null) => {
    const kart = k ?? {
      id: s.newId(),
      name: '',
      chassis: null,
      engine: null,
      notes: null,
      createdAt: 0,
    };
    setEditing(kart);
    setName(kart.name);
    setChassis(kart.chassis ?? '');
    setEngine(kart.engine ?? '');
    setNotes(kart.notes ?? '');
    setRental({
      rental: kart.kind === 'rental',
      number: kart.rentalNumber ?? '',
      centerTrackId: kart.centerTrackId ?? null,
    });
  };

  const save = async () => {
    if (!editing || !name.trim()) return;
    await s.repos.karts.upsert({
      ...editing,
      createdAt: editing.createdAt || Date.now(),
      name: name.trim(),
      chassis: chassis.trim() || null,
      engine: engine.trim() || null,
      notes: notes.trim() || null,
      kind: rental.rental ? 'rental' : 'owned',
      kartType: rental.rental ? 'rental' : (editing.kartType ?? null),
      rentalNumber: rental.rental ? rental.number.trim() || null : null,
      centerTrackId: rental.rental ? rental.centerTrackId : null,
    });
    if (!settings.activeKartId) await update({ activeKartId: editing.id });
    setEditing(null);
    reload();
  };

  /** No confirmation: the kart disappears, a toast offers "Undo" for 5 s. */
  const remove = (k: Kart) => {
    const wasActive = settings.activeKartId === k.id;
    if (wasActive) void update({ activeKartId: null });
    undoableDelete({
      kind: 'kart',
      id: k.id,
      message: t('karts.deleted', { name: k.name }),
      commit: () => s.repos.karts.remove(k.id),
      onUndo: wasActive ? () => void update({ activeKartId: k.id }) : undefined,
    });
  };

  const karts = (data ?? []).filter((k) => !kartHidden(k.id));
  return (
    <Screen scroll contentStyle={{ gap: theme.space(4) }} testID="karts-screen">
      <Text color="textDim">{t('karts.hint')}</Text>
      {!data && loading ? <ListSkeleton count={2} height={56} testID="karts-skeleton" /> : null}
      {data && karts.length === 0 ? (
        <EmptyState icon="kart" title={t('karts.empty')} message={t('karts.emptyMessage')} />
      ) : null}
      <View style={{ gap: theme.space(1) }}>
        {karts.map((k) => (
          <ListItem
            key={k.id}
            title={k.name}
            subtitle={[k.chassis, k.engine].filter(Boolean).join(' · ') || undefined}
            icon={settings.activeKartId === k.id ? 'check' : 'kart'}
            iconColor={settings.activeKartId === k.id ? 'accent' : undefined}
            onPress={() => void update({ activeKartId: k.id })}
            accessibilityHint={t('karts.selectHint')}
            right={
              <View style={{ flexDirection: 'row' }}>
                <IconButton
                  icon="edit"
                  accessibilityLabel={t('karts.edit', { name: k.name })}
                  onPress={() => open(k)}
                  testID={`karts-edit-${k.id}`}
                />
                <IconButton
                  icon="trash"
                  accessibilityLabel={t('karts.deleteA11y', { name: k.name })}
                  onPress={() => remove(k)}
                  color="danger"
                  testID={`karts-delete-${k.id}`}
                />
              </View>
            }
            testID={`karts-item-${k.id}`}
          />
        ))}
      </View>
      <Button
        label={t('karts.add')}
        icon="plus"
        block
        onPress={() => open(null)}
        testID="karts-add"
      />

      <Sheet visible={editing != null} onClose={() => setEditing(null)} title={t('karts.form')}>
        <View style={{ gap: theme.space(3) }}>
          <TextField
            label={t('karts.name')}
            value={name}
            onChangeText={setName}
            testID="karts-name"
          />
          <TextField
            label={t('karts.chassis')}
            value={chassis}
            onChangeText={setChassis}
            testID="karts-chassis"
          />
          <TextField
            label={t('karts.engine')}
            value={engine}
            onChangeText={setEngine}
            testID="karts-engine"
          />
          <TextField
            label={t('karts.notes')}
            value={notes}
            onChangeText={setNotes}
            multiline
            testID="karts-notes"
          />
          <RentalKartFields value={rental} onChange={setRental} />
          <Button
            label={t('karts.save')}
            block
            disabled={!name.trim()}
            onPress={() => void save()}
            testID="karts-save"
          />
        </View>
      </Sheet>
    </Screen>
  );
}
