/**
 * @chrono/db-types — types du schéma Supabase, partagés par l'app et les Edge Functions.
 *
 *   import type { Database, Tables } from '@chrono/db-types';
 *   const supabase = createClient<Database>(url, key);
 *
 * `database.ts` est GÉNÉRÉ (`npm run gen -w @chrono/db-types`), ne pas le modifier à la main.
 */
export type { Database, Functions, Json, Tables, TablesInsert, TablesUpdate } from './database';
