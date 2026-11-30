/**
 * "Undo instead of confirm" deletions. The item disappears from every list at once, a toast offers
 * "Undo" and the real deletion only runs when the toast has expired. Undo just cancels the timer:
 * nothing has to be rebuilt (sessions keep their GPS trace, tracks their linked sessions).
 * If the app is killed during the delay, nothing is deleted (safe side).
 */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';

import { useToast } from '@/design';

/** Toast duration (ms); the deletion runs a little after it so a last-moment undo still wins. */
export const UNDO_MS = 5000;
const COMMIT_MARGIN_MS = 300;

export type DeleteKind = 'session' | 'track' | 'kart';

interface PendingState {
  /** `${kind}:${id}` → hidden from lists (pending or deleted during this run) */
  hidden: Record<string, true>;
}

export const usePendingDeletes = create<PendingState>(() => ({ hidden: {} }));

interface Pending {
  timer: ReturnType<typeof setTimeout>;
  commit: () => Promise<unknown>;
}
const pending = new Map<string, Pending>();

const keyOf = (kind: DeleteKind, id: string) => `${kind}:${id}`;

function setHidden(key: string, hidden: boolean) {
  usePendingDeletes.setState((s) => {
    const next = { ...s.hidden };
    if (hidden) next[key] = true;
    else delete next[key];
    return { hidden: next };
  });
}

async function run(key: string, p: Pending) {
  pending.delete(key);
  try {
    await p.commit();
  } catch {
    // the item could not be deleted: show it again rather than lose track of it
    setHidden(key, false);
  }
}

/** Hides the item now and deletes it after `ms`. Returns `undo` (no-op once committed). */
export function scheduleDelete(
  kind: DeleteKind,
  id: string,
  commit: () => Promise<unknown>,
  ms = UNDO_MS + COMMIT_MARGIN_MS,
): () => void {
  const key = keyOf(kind, id);
  const prev = pending.get(key);
  if (prev) clearTimeout(prev.timer);
  setHidden(key, true);
  const p: Pending = { commit, timer: setTimeout(() => void run(key, p), ms) };
  pending.set(key, p);
  return () => {
    const cur = pending.get(key);
    if (cur !== p) return;
    clearTimeout(p.timer);
    pending.delete(key);
    setHidden(key, false);
  };
}

/** Runs every pending deletion now (tests, or before an action that needs a clean database). */
export async function flushPendingDeletes(): Promise<void> {
  const all = [...pending.entries()];
  for (const [key, p] of all) {
    clearTimeout(p.timer);
    await run(key, p);
  }
}

/** Tests: forget every pending deletion and hidden id. */
export function resetPendingDeletes(): void {
  for (const p of pending.values()) clearTimeout(p.timer);
  pending.clear();
  usePendingDeletes.setState({ hidden: {} });
}

/** `isHidden(id)` for one kind, re-rendering when the set changes. */
export function useHidden(kind: DeleteKind): (id: string) => boolean {
  const hidden = usePendingDeletes((s) => s.hidden);
  return useCallback((id: string) => hidden[keyOf(kind, id)] === true, [hidden, kind]);
}

export interface UndoableDelete {
  kind: DeleteKind;
  id: string;
  /** toast text, e.g. "Session supprimée" */
  message: string;
  /** the real deletion, run when the toast expires */
  commit: () => Promise<unknown>;
  /** extra state to restore on undo (e.g. the active kart) */
  onUndo?: () => void;
}

/** Delete with an "Undo" toast instead of a confirmation dialog. */
export function useUndoableDelete(): (d: UndoableDelete) => void {
  const toast = useToast();
  const { t } = useTranslation('common');
  return useCallback(
    (d: UndoableDelete) => {
      const undo = scheduleDelete(d.kind, d.id, d.commit);
      toast.show({
        message: d.message,
        durationMs: UNDO_MS,
        action: {
          label: t('common:actions.undo'),
          onPress: () => {
            undo();
            d.onUndo?.();
          },
        },
      });
    },
    [toast, t],
  );
}
