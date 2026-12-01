/**
 * Démarre une base PGlite qui imite Supabase : stub (rôles, auth, storage, realtime, extensions),
 * migrations dans l'ordre, puis `supabase/seed.sql` (comme `supabase db reset`).
 * Réutilisable par d'autres scripts (génération de types, tests Node).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { pgtap } from '@electric-sql/pglite-pgtap';
import { postgis } from '@electric-sql/pglite-postgis';

const HERE = dirname(fileURLToPath(import.meta.url));
export const SUPABASE_DIR = resolve(HERE, '..', '..');
export const MIGRATIONS_DIR = join(SUPABASE_DIR, 'migrations');
export const TESTS_DIR = join(SUPABASE_DIR, 'tests', 'database');
export const SEED_FILE = join(SUPABASE_DIR, 'seed.sql');

/**
 * Extensions absentes de PGlite : leurs schémas sont fournis par stub.sql, on retire donc leur
 * `create extension` des migrations (le CLI, lui, les crée pour de bon).
 */
const UNAVAILABLE_EXTENSIONS =
  /^[ \t]*create[ \t]+extension[ \t]+(?:if[ \t]+not[ \t]+exists[ \t]+)?"?(?:pg_cron|pg_net|supabase_vault)"?[^;]*;/gim;

export function prepareMigration(sql) {
  return sql.replace(
    UNAVAILABLE_EXTENSIONS,
    (m) => `-- harnais PGlite : ${m.trim().split('\n')[0]} (stub)`,
  );
}

export function listMigrations() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((n) => n.endsWith('.sql'))
    .sort();
}

/** @returns {Promise<PGlite>} */
export async function bootDatabase({ seed = true, log = () => {} } = {}) {
  const db = new PGlite({ extensions: { pgtap, postgis } });
  await db.waitReady;
  await db.exec(readFileSync(join(HERE, 'stub.sql'), 'utf8'));
  for (const name of listMigrations()) {
    const sql = prepareMigration(readFileSync(join(MIGRATIONS_DIR, name), 'utf8'));
    try {
      await db.exec(sql);
    } catch (e) {
      e.message = `migration ${name} : ${e.message}`;
      throw e;
    }
    log(`migration ${name}`);
  }
  if (seed && existsSync(SEED_FILE)) {
    try {
      await db.exec(readFileSync(SEED_FILE, 'utf8'));
    } catch (e) {
      e.message = `seed.sql : ${e.message}`;
      throw e;
    }
    log('seed.sql');
  }
  // search_path des rôles Supabase : "$user", public, extensions
  await db.exec('set search_path = "$user", public, extensions');
  return db;
}

/** Les lignes TAP produites par un fichier pgTAP (le résultat de chaque `select ok(…)`, `finish()`…). */
export function tapLines(results) {
  const lines = [];
  for (const r of results) {
    for (const row of r.rows ?? []) {
      const v = Object.values(row)[0];
      if (typeof v !== 'string') continue;
      for (const l of v.split('\n')) lines.push(l);
    }
  }
  return lines.filter((l) => /^(ok |not ok |\d+\.\.\d+|#|Bail out)/.test(l));
}

/** Analyse d'une sortie TAP → { plan, run, failed: string[], todo, skipped }. */
export function summarizeTap(lines) {
  let plan = null;
  let run = 0;
  const failed = [];
  for (const l of lines) {
    const p = /^1\.\.(\d+)/.exec(l);
    if (p) plan = Number(p[1]);
    else if (/^not ok /.test(l)) {
      run++;
      if (!/# TODO/i.test(l)) failed.push(l);
    } else if (/^ok /.test(l)) run++;
  }
  return { plan, run, failed };
}
