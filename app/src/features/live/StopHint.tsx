/**
 * « Hold to finish » hint, shown when the driver taps the stop button or presses back. Local
 * version of the ux tip (`features/common/Tip.tsx` was not merged when this was written): a
 * pill that fades in next to the button and goes away by itself.
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { FadeIn, Icon, liveColors, Text, useTheme, withAlpha } from '@/design';

/** Time on screen (ms). */
export const STOP_HINT_MS = 4000;

export function StopHint({ visible, onHide }: { visible: boolean; onHide: () => void }) {
  const { t } = useTranslation('live');
  const { space, radius } = useTheme();

  useEffect(() => {
    if (!visible) return;
    const id = setTimeout(onHide, STOP_HINT_MS);
    return () => clearTimeout(id);
  }, [visible, onHide]);

  if (!visible) return null;
  return (
    <FadeIn offset={6}>
      <View
        accessibilityLiveRegion="polite"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: space(2),
          paddingHorizontal: space(3),
          paddingVertical: space(1),
          borderRadius: radius.pill,
          backgroundColor: withAlpha(liveColors.text, 0.14),
        }}
      >
        <Icon name="stop" size={16} rawColor={liveColors.text} />
        <Text variant="body" style={{ color: liveColors.text }} testID="live-stop-hint">
          {t('stop.hint')}
        </Text>
      </View>
    </FadeIn>
  );
}
