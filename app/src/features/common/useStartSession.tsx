/**
 * "Start" from anywhere in 2 taps at most: tap 1 = Start; when the phone GPS is needed and the
 * location permission was never asked, tap 2 = "Allow" in a short explanation (then the system
 * prompt). With a connected KartBox or an already answered permission, Start opens Live directly.
 */
import { useCallback, useRef, useState, type ReactNode } from 'react';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Sheet } from '@/design';
import { PermissionExplainer } from '@/features/permissions/PermissionExplainer';
import { requestForegroundLocation } from '@/features/permissions/permissions';
import { useKartBox } from '@/services/ble/hooks';

export function openLive(trackId?: string | null): void {
  router.push({ pathname: '/live', params: trackId ? { trackId } : {} });
}

/** Does starting need the explanation first? (phone GPS, permission never asked) */
export async function needsLocationExplanation(boxConnected: boolean): Promise<boolean> {
  if (boxConnected) return false;
  const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
  return !!perm && !perm.granted && perm.canAskAgain;
}

export function useStartSession(): { start: (trackId?: string | null) => void; sheet: ReactNode } {
  const { t } = useTranslation('live');
  const box = useKartBox();
  const [explain, setExplain] = useState(false);
  const [busy, setBusy] = useState(false);
  const trackRef = useRef<string | null>(null);

  const start = useCallback(
    (trackId?: string | null) => {
      trackRef.current = trackId ?? null;
      void needsLocationExplanation(box.connected).then((need) =>
        need ? setExplain(true) : openLive(trackRef.current),
      );
    },
    [box.connected],
  );

  const allow = () => {
    setBusy(true);
    void requestForegroundLocation().then(() => {
      setBusy(false);
      setExplain(false);
      openLive(trackRef.current);
    });
  };
  const later = () => {
    setExplain(false);
    openLive(trackRef.current);
  };

  const sheet = (
    <Sheet visible={explain} onClose={() => setExplain(false)}>
      <PermissionExplainer
        icon="gps"
        title={t('live:start.permission.title')}
        points={[
          { icon: 'chrono', text: t('live:start.permission.why') },
          { icon: 'check', text: t('live:start.permission.local') },
        ]}
        primary={t('live:start.permission.allow')}
        onPrimary={allow}
        secondary={t('live:start.permission.later')}
        onSecondary={later}
        busy={busy}
        testID="start-location"
      />
    </Sheet>
  );
  return { start, sheet };
}
