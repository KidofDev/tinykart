/**
 * Harnais de tests de base de données — `npm run test:db`.
 *
 *   node supabase/tests/harness/run.mjs [--verbose] [--no-seed] [filtre …]
 *
 * Charge le stub Supabase, les migrations et le seed dans PGlite (PostGIS + pgTAP), puis exécute
 * chaque fichier `supabase/tests/database/*.sql` (les mêmes que `supabase test db` en CI).
 * Sortie TAP résumée ; code de sortie ≠ 0 au moindre test en échec, plan non respecté ou erreur SQL.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { bootDatabase, summarizeTap, tapLines, TESTS_DIR } from './lib.mjs';

const args = process.argv.slice(2);
const verbose = args.includes('--verbose');
const seed = !args.includes('--no-seed');
const filters = args.filter((a) => !a.startsWith('--'));

const t0 = Date.now();
let db;
try {
  db = await bootDatabase({ seed, log: verbose ? (m) => console.log(`# ${m}`) : undefined });
} catch (e) {
  console.error(`# ÉCHEC du chargement de la base : ${e.message}`);
  process.exit(2);
}

const files = readdirSync(TESTS_DIR)
  .filter((n) => n.endsWith('.sql'))
  .filter((n) => filters.length === 0 || filters.some((f) => n.includes(f)))
  .sort();

if (files.length === 0) {
  console.error('# aucun fichier de test trouvé dans supabase/tests/database/');
  process.exit(2);
}

let totalTests = 0;
let totalFailed = 0;
let brokenFiles = 0;

for (const name of files) {
  const sql = readFileSync(join(TESTS_DIR, name), 'utf8');
  let lines = [];
  let sqlError = null;
  try {
    lines = tapLines(await db.exec(sql));
  } catch (e) {
    sqlError = e;
  }
  // un fichier doit se terminer par `rollback` ; s'il a échoué en route, on referme la transaction
  // (et on remet le rôle de session) pour ne pas contaminer le fichier suivant.
  try {
    await db.exec('rollback; reset role;');
  } catch {
    /* rien à annuler */
  }

  const { plan, run, failed } = summarizeTap(lines);
  const planOk = plan !== null && plan === run;
  totalTests += run;
  totalFailed += failed.length;

  const ok = !sqlError && failed.length === 0 && planOk;
  if (!ok) brokenFiles++;
  console.log(`${ok ? 'ok    ' : 'ÉCHEC '} ${name} (${run} tests)`);
  if (verbose || !ok) for (const l of lines) console.log(`    ${l}`);
  if (sqlError) console.log(`    # erreur SQL : ${sqlError.message}`);
  if (!sqlError && !planOk) {
    console.log(
      plan === null
        ? '    # aucun plan (select plan(n) / finish() manquant)'
        : `    # plan non respecté : ${plan} annoncés, ${run} exécutés`,
    );
  }
}

const secs = ((Date.now() - t0) / 1000).toFixed(1);
console.log(
  `\n${brokenFiles === 0 ? 'OK' : 'ÉCHEC'} — ${files.length} fichiers, ${totalTests} tests, ` +
    `${totalFailed} en échec, ${brokenFiles} fichier(s) en défaut (${secs} s)`,
);
await db.close();
process.exit(brokenFiles === 0 ? 0 : 1);
