/**
 * Command from the stand, shown BIG on the Live screen for a few seconds (once per command: the
 * pilot side already de-duplicates). A haptic pulse tells the pilot without reading. Renders nothing
 * unless a sharing is running, so the timing screen is untouched otherwise.
 */
import { useEffect } from 'react';
import { Pressable } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';

import { Text, liveColors, useTheme } from '@/design';
import { getSharing, useSharingState } from '@/services/stand';

export const COMMAND_SHOW_MS = 8000;

export function StandCommandBanner() {
  const { t } = useTranslation('cloud');
  const theme = useTheme();
  const cmd = useSharingState().lastCommand;
  const id = cmd?.id;

  useEffect(() => {
    if (!id) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    const h = setTimeout(() => getSharing().dismissCommand(id), COMMAND_SHOW_MS);
    return () => clearTimeout(h);
  }, [id]);

  if (!cmd) return null;
  const label = cmd.c === 'TXT' ? (cmd.t ?? '') : t(`stand.commands.${cmd.c}`);
  return (
    <Pressable
      onPress={() => getSharing().dismissCommand(cmd.id)}
      accessibilityRole="alert"
      accessibilityLabel={`${t('stand.fromStand')}: ${label}`}
      accessibilityHint={t('stand.dismiss')}
      testID="stand-command-banner"
      style={{
        position: 'absolute',
        left: theme.space(6),
        right: theme.space(6),
        top: theme.space(4),
        paddingVertical: theme.space(4),
        paddingHorizontal: theme.space(5),
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors.warning,
        alignItems: 'center',
      }}
    >
      <Text variant="caption" style={{ color: theme.colors.bg }}>
        {t('stand.fromStand')}
      </Text>
      <Text
        variant="numericL"
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ color: liveColors.neutral }}
        testID="stand-command-text"
      >
        {label}
      </Text>
    </Pressable>
  );
}
