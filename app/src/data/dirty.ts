/**
 * Write notifications from the repositories to the sync service (mission improve).
 *
 * The repos call `markDirty` after every local write; the sync service registers itself with
 * `setDirtyListener` when it starts. Without a listener (no backend configured, tests) the call is
 * a no-op, so the data layer never depends on the network code.
 */
import type { SyncEntity } from '@/services/contracts';

export type DirtyOp = 'upsert' | 'delete';
export type DirtyListener = (entity: SyncEntity, id: string, op: DirtyOp) => void;

let listener: DirtyListener | null = null;

export function setDirtyListener(l: DirtyListener | null): void {
  listener = l;
}

/** Never throws, never blocks: a failing listener must not break a local write. */
export function markDirty(entity: SyncEntity, id: string, op: DirtyOp): void {
  if (!listener) return;
  try {
    listener(entity, id, op);
  } catch {
    // the sync layer logs its own errors; local data is already safe
  }
}
