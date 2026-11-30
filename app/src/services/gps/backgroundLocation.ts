/**
 * One background location task shared by two users:
 *  - 'tracking': the phone GPS provider needs every location (full accuracy);
 *  - 'keepAlive': the KartBox provider only needs the Android foreground service that the
 *    task carries, so the process keeps receiving BLE notifications screen-locked
 *    (lowest accuracy, one update per minute: negligible battery cost).
 * Both can be active at once (phone fallback during a KartBox session): the task runs with
 * the most demanding profile, and only stops when nobody needs it any more.
 * Operations are serialized; a failed start leaves the previous state in place and rejects.
 * Pure logic: the expo-location calls are behind `BackgroundLocationDriver`.
 */
import type { Unsubscribe } from '../contracts';
import type { PhoneLocation } from './PhoneGpsProvider';

export type BackgroundProfile = 'tracking' | 'keepAlive';

export interface BackgroundLocationDriver {
  /** (Re)starts the background updates with the options of `profile`. */
  start(profile: BackgroundProfile): Promise<void>;
  stop(): Promise<void>;
  /** Installs (or clears) the receiver of the task's location batches. */
  setListener(l: ((locs: PhoneLocation[]) => void) | null): void;
}

export interface BackgroundLocationController {
  acquireTracking(cb: (l: PhoneLocation) => void): Promise<Unsubscribe>;
  acquireKeepAlive(): Promise<Unsubscribe>;
  /** profile currently applied to the task (null = stopped) */
  current(): BackgroundProfile | null;
}

export function createBackgroundLocationController(
  driver: BackgroundLocationDriver,
): BackgroundLocationController {
  let tracking: ((l: PhoneLocation) => void) | null = null;
  let keepAlives = 0;
  let applied: BackgroundProfile | null = null;
  let chain: Promise<unknown> = Promise.resolve();

  const dispatch = (locs: PhoneLocation[]) => {
    const cb = tracking;
    if (cb) for (const l of locs) cb(l);
  };

  const desired = (): BackgroundProfile | null =>
    tracking ? 'tracking' : keepAlives > 0 ? 'keepAlive' : null;

  /** serialized: brings the task in line with `desired()` */
  const apply = (): Promise<void> => {
    const run = chain.then(async () => {
      const want = desired();
      if (want === applied) return;
      if (want === null) {
        applied = null;
        driver.setListener(null);
        try {
          await driver.stop();
        } catch {
          // already stopped
        }
        return;
      }
      driver.setListener(dispatch);
      await driver.start(want);
      applied = want;
    });
    chain = run.catch(() => undefined);
    return run;
  };

  /** after a failed start: restore the previous state, then rethrow */
  const rollback = async (e: unknown): Promise<never> => {
    if (applied === null) driver.setListener(null);
    await apply().catch(() => undefined);
    throw e;
  };

  return {
    async acquireTracking(cb) {
      tracking = cb;
      try {
        await apply();
      } catch (e) {
        if (tracking === cb) tracking = null;
        return rollback(e);
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        if (tracking === cb) tracking = null;
        void apply().catch(() => undefined);
      };
    },
    async acquireKeepAlive() {
      keepAlives++;
      try {
        await apply();
      } catch (e) {
        keepAlives--;
        return rollback(e);
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        keepAlives--;
        void apply().catch(() => undefined);
      };
    },
    current: () => applied,
  };
}
