/** Test adapter: SqlDb over Node's built-in synchronous SQLite (node:sqlite). */
import type { SqlDb, SqlValue } from '../sql';

interface NodeStatement {
  run(...p: SqlValue[]): { changes: number | bigint };
  all(...p: SqlValue[]): unknown[];
  get(...p: SqlValue[]): unknown;
}
interface NodeDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeStatement;
}

export function createMemoryDb(): SqlDb {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite') as {
    DatabaseSync: new (path: string) => NodeDatabase;
  };
  const db = new DatabaseSync(':memory:');
  const plain = <T>(row: unknown): T => ({ ...(row as object) }) as T;
  return {
    async execAsync(sql) {
      db.exec(sql);
    },
    async runAsync(sql, params) {
      const r = db.prepare(sql).run(...params);
      return { changes: Number(r.changes) };
    },
    async getAllAsync<T>(sql: string, params: SqlValue[]) {
      return db
        .prepare(sql)
        .all(...params)
        .map((r) => plain<T>(r));
    },
    async getFirstAsync<T>(sql: string, params: SqlValue[]) {
      const r = db.prepare(sql).get(...params);
      return r == null ? null : plain<T>(r);
    },
    async withTransactionAsync(task) {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
