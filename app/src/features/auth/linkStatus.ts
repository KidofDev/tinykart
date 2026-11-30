/**
 * Result of the last auth deep link (verification, magic link, recovery), shared between the
 * boot hook that handles the link and the `account/callback` / `account/reset` screens.
 */
import { create } from 'zustand';

import type { AuthErrorCode } from '@/services/contracts';

export interface LinkStatus {
  state: 'idle' | 'working' | 'signedIn' | 'recovery' | 'error';
  error?: AuthErrorCode;
}

export const useLinkStatus = create<LinkStatus>(() => ({ state: 'idle' }));

export function setLinkStatus(s: LinkStatus): void {
  useLinkStatus.setState(s, true);
}
