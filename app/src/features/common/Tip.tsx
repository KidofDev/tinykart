/**
 * Contextual tip: a small bubble pointing at an element, shown ONCE per id (`tipsSeen[id]`),
 * closable, globally switchable off (`tipsEnabled`) and announced to screen readers.
 * Place it right above (placement "above") or below the element it explains.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Icon, IconButton, Text, useTheme } from '@/design';
import { useSettingsStore } from '@/stores/settings';
import { getServices } from '@/services/registry';

/** Tip ids used across the app (the Live one is placed by the Live screen). */
export const TIP_IDS = {
  homeStart: 'home-start',
  sessionLap: 'session-lap',
  editorLine: 'editor-line',
  sessionsFilters: 'sessions-filters',
  liveStop: 'live-stop',
} as const;
export type TipId = (typeof TIP_IDS)[keyof typeof TIP_IDS];

/** Marks a tip as seen (persisted). Reads the latest store value to avoid lost updates. */
export function markTipSeen(id: string): Promise<void> {
  const store = useSettingsStore.getState();
  if (store.settings.tipsSeen[id]) return Promise.resolve();
  return store
    .update(getServices().repos.settings, {
      tipsSeen: { ...store.settings.tipsSeen, [id]: true },
    })
    .catch(() => {});
}

/** Should this tip appear now? Decided once, when the host mounts. */
export function useTipVisible(id: string): [boolean, () => void] {
  const [open, setOpen] = useState(() => {
    const s = useSettingsStore.getState().settings;
    return s.tipsEnabled && !s.tipsSeen[id];
  });
  const enabled = useSettingsStore((s) => s.settings.tipsEnabled);
  useEffect(() => {
    // shown once: it counts as seen as soon as it is displayed
    if (open) void markTipSeen(id);
    // only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return [open && enabled, () => setOpen(false)];
}

export function Tip({
  id,
  text,
  placement = 'above',
  style,
}: {
  id: string;
  /** already translated text (namespace `tips`) */
  text: string;
  /** where the bubble sits relative to the element it explains */
  placement?: 'above' | 'below';
  style?: StyleProp<ViewStyle>;
}) {
  const [visible, close] = useTipVisible(id);
  const { t } = useTranslation('tips');
  const theme = useTheme();

  useEffect(() => {
    if (visible) AccessibilityInfo.announceForAccessibility?.(t('tips:a11y', { text }));
    // announce once, when it appears
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;
  const arrow = (
    <View
      style={{
        alignSelf: 'center',
        width: 12,
        height: 12,
        backgroundColor: theme.colors.accent,
        transform: [{ rotate: '45deg' }],
        marginTop: placement === 'below' ? 0 : -6,
        marginBottom: placement === 'below' ? -6 : 0,
      }}
    />
  );
  return (
    <View style={style} testID={`tip-${id}`}>
      {placement === 'below' ? arrow : null}
      <View
        accessible
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
        accessibilityLabel={t('tips:a11y', { text })}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space(2),
          paddingLeft: theme.space(3),
          paddingVertical: theme.space(1),
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.accent,
        }}
      >
        <Icon name="info" size={18} rawColor={theme.colors.onAccent} />
        <Text style={{ flex: 1, color: theme.colors.onAccent }} variant="caption">
          {text}
        </Text>
        <IconButton
          icon="close"
          size={36}
          color="onAccent"
          accessibilityLabel={t('tips:close')}
          onPress={close}
          testID={`tip-${id}-close`}
        />
      </View>
      {placement === 'above' ? arrow : null}
    </View>
  );
}
