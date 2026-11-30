/**
 * Guided KartBox pairing, as a pure reducer (tested without BLE):
 * intro (switch on, bring closer) → scanning → found → connecting → connected → ready (battery).
 * Errors carry a cause the UI turns into "cause + fix": Bluetooth refused, nothing found, failed.
 */
import type { DiscoveredBox } from '@/services/contracts';

export type PairingPhase =
  | 'intro'
  | 'denied'
  | 'scanning'
  | 'notFound'
  | 'found'
  | 'connecting'
  | 'connected'
  | 'ready'
  | 'failed';

export interface PairingState {
  phase: PairingPhase;
  boxes: DiscoveredBox[];
  /** box being connected / connected */
  boxId: string | null;
  batteryPct: number | null;
  charging: boolean;
}

export type PairingEvent =
  | { type: 'start' }
  | { type: 'denied' }
  | { type: 'scanStarted' }
  | { type: 'found'; box: DiscoveredBox }
  | { type: 'scanTimeout' }
  | { type: 'connect'; id: string }
  | { type: 'connected' }
  | { type: 'battery'; pct: number; charging: boolean }
  | { type: 'failed' }
  | { type: 'retry' };

export const PAIRING_INITIAL: PairingState = {
  phase: 'intro',
  boxes: [],
  boxId: null,
  batteryPct: null,
  charging: false,
};

/** Strongest signal first (unknown RSSI last), so the closest box is on top. */
function sortBoxes(boxes: DiscoveredBox[]): DiscoveredBox[] {
  return [...boxes].sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999));
}

export function pairingReducer(s: PairingState, e: PairingEvent): PairingState {
  switch (e.type) {
    case 'start':
    case 'retry':
      return { ...PAIRING_INITIAL, phase: 'intro' };
    case 'denied':
      return { ...s, phase: 'denied' };
    case 'scanStarted':
      return { ...s, phase: 'scanning', boxes: [], boxId: null };
    case 'found': {
      if (s.phase !== 'scanning' && s.phase !== 'found') return s;
      const others = s.boxes.filter((b) => b.id !== e.box.id);
      return { ...s, phase: 'found', boxes: sortBoxes([...others, e.box]) };
    }
    case 'scanTimeout':
      return s.phase === 'scanning' ? { ...s, phase: 'notFound' } : s;
    case 'connect':
      return { ...s, phase: 'connecting', boxId: e.id };
    case 'connected':
      return s.phase === 'connecting' ? { ...s, phase: 'connected' } : s;
    case 'battery':
      if (s.phase !== 'connected' && s.phase !== 'ready') return s;
      return { ...s, phase: 'ready', batteryPct: e.pct, charging: e.charging };
    case 'failed':
      return { ...s, phase: 'failed' };
    default:
      return s;
  }
}

/** The five visible milestones: switch on, bring closer, detected, connected, battery. */
export const PAIRING_MILESTONES = [
  'powerOn',
  'approach',
  'detected',
  'connected',
  'battery',
] as const;
export type PairingMilestone = (typeof PAIRING_MILESTONES)[number];

/** Number of milestones reached (0..5). */
export function milestonesReached(phase: PairingPhase): number {
  switch (phase) {
    case 'scanning':
    case 'notFound':
      return 1;
    case 'found':
    case 'connecting':
    case 'failed':
      return 3;
    case 'connected':
      return 4;
    case 'ready':
      return 5;
    default:
      return 0;
  }
}
