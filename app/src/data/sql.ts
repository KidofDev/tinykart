/**
 * Minimal async SQL surface used by the repositories. `expo-sqlite`'s SQLiteDatabase
 * satisfies it in the app; tests use an adapter over `node:sqlite` (see __tests__/nodeDb.ts).
 */
export type SqlValue = string | number | null;

export interface SqlDb {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: SqlValue[]): Promise<{ changes: number }>;
  getAllAsync<T>(source: string, params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(source: string, params: SqlValue[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

/** Lazily-resolved database handle (repos are created synchronously, the DB opens on first use). */
export type DbProvider = () => Promise<SqlDb>;
