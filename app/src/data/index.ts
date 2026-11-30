import { openDatabaseAsync } from 'expo-sqlite';

import { migrate } from './schema';
import type { SqlDb } from './sql';

export * from './repos';
export { markDirty, setDirtyListener, type DirtyListener, type DirtyOp } from './dirty';
export * from './schema';
export type { DbProvider, SqlDb, SqlValue } from './sql';

export const DB_NAME = 'chronokart.db';

let opening: Promise<SqlDb> | null = null;

/** Opens (once) the app database, enables WAL and runs migrations. */
export function getDatabase(): Promise<SqlDb> {
  if (!opening) {
    opening = (async () => {
      const db = await openDatabaseAsync(DB_NAME);
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
      const adapter: SqlDb = {
        execAsync: (s) => db.execAsync(s),
        runAsync: (s, p) => db.runAsync(s, p),
        getAllAsync: (s, p) => db.getAllAsync(s, p),
        getFirstAsync: (s, p) => db.getFirstAsync(s, p),
        withTransactionAsync: (task) => db.withTransactionAsync(task),
      };
      await migrate(adapter);
      return adapter;
    })().catch((e: unknown) => {
      opening = null;
      throw e;
    });
  }
  return opening;
}
