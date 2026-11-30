/** Pilot profile editor (first name, level, kart type, category), stored in `settings.profile`. */
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Chip, Sheet, Text, TextField, useTheme } from '@/design';
import type { KartType, PilotLevel, PilotProfile } from '@/services/contracts';

export const PILOT_LEVELS: readonly PilotLevel[] = [
  'beginner',
  'regular',
  'advanced',
  'competition',
];
export const KART_TYPES: readonly KartType[] = ['rental', 'twoStroke', 'fourStroke', 'electric'];

/** One-line summary for the settings row ("Regular · 2-stroke · X30"). */
export function profileSummary(p: PilotProfile, t: (k: string) => string): string {
  return [
    p.level ? t(`settings:profile.levels.${p.level}`) : null,
    p.kartType ? t(`settings:profile.kartTypes.${p.kartType}`) : null,
    p.category.trim() || null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function ProfileSheet({
  visible,
  profile,
  onClose,
  onSave,
}: {
  visible: boolean;
  profile: PilotProfile;
  onClose: () => void;
  onSave: (p: Partial<PilotProfile>) => void;
}) {
  const { t } = useTranslation('settings');
  const theme = useTheme();
  const [firstName, setFirstName] = useState(profile.firstName);
  const [level, setLevel] = useState<PilotLevel | null>(profile.level);
  const [kartType, setKartType] = useState<KartType | null>(profile.kartType);
  const [category, setCategory] = useState(profile.category);
  // reload the form each time the sheet opens (adjusting state during render, React docs pattern)
  const [openedFor, setOpenedFor] = useState<boolean>(false);
  if (visible !== openedFor) {
    setOpenedFor(visible);
    if (visible) {
      setFirstName(profile.firstName);
      setLevel(profile.level);
      setKartType(profile.kartType);
      setCategory(profile.category);
    }
  }

  const chips = { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(2) } as const;
  return (
    <Sheet visible={visible} onClose={onClose} title={t('profile.title')} testID="profile-sheet">
      <View style={{ gap: theme.space(4) }}>
        <TextField
          label={t('profile.firstName')}
          value={firstName}
          onChangeText={setFirstName}
          autoCapitalize="words"
          testID="profile-first-name"
        />
        <View style={{ gap: theme.space(2) }}>
          <Text variant="label" color="textDim">
            {t('profile.level')}
          </Text>
          <View style={chips}>
            {PILOT_LEVELS.map((l) => (
              <Chip
                key={l}
                label={t(`profile.levels.${l}`)}
                selected={level === l}
                onPress={() => setLevel(level === l ? null : l)}
                testID={`profile-level-${l}`}
              />
            ))}
          </View>
        </View>
        <View style={{ gap: theme.space(2) }}>
          <Text variant="label" color="textDim">
            {t('profile.kartType')}
          </Text>
          <View style={chips}>
            {KART_TYPES.map((k) => (
              <Chip
                key={k}
                label={t(`profile.kartTypes.${k}`)}
                selected={kartType === k}
                onPress={() => setKartType(kartType === k ? null : k)}
                testID={`profile-kart-${k}`}
              />
            ))}
          </View>
        </View>
        <TextField
          label={t('profile.category')}
          value={category}
          onChangeText={setCategory}
          placeholder={t('profile.categoryPlaceholder')}
          testID="profile-category"
        />
        <Button
          label={t('profile.save')}
          block
          haptic="success"
          onPress={() =>
            onSave({
              firstName: firstName.trim(),
              level,
              kartType,
              category: category.trim(),
              updatedAt: Date.now(),
            })
          }
          testID="profile-save"
        />
      </View>
    </Sheet>
  );
}
