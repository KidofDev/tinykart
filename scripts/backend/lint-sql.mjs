// Lint SQL lisible sans compte GitHub : lance `supabase db lint` en JSON et publie, pour chaque
// entrée de niveau `error` (et `warning`), la fonction, le message complet, le contexte et la requête
// en annotations (::error:: / ::warning::). Échoue si au moins une erreur. Aucune dépendance.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const log = `${process.env.RUNNER_TEMP ?? '/tmp'}/db-lint.json`;
const r = spawnSync(
  'supabase',
  ['db', 'lint', '--level', 'warning', '--fail-on', 'error', '--output-format', 'json'],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);
const out = `${r.stdout ?? ''}`;
writeFileSync(log, out + (r.stderr ? `\n--- stderr ---\n${r.stderr}` : ''));
// %, \r et \n ne passent pas tels quels dans une annotation
const esc = (s) =>
  String(s ?? '')
    .replace(/%/g, '%25')
    .replace(/\r/g, '')
    .replace(/\n/g, '%0A')
    .slice(0, 3000);
const note = (level, title, msg) =>
  console.log(`::${level} title=${esc(title).slice(0, 120)}::${msg}`);

let data;
try {
  data = JSON.parse(out);
} catch {
  data = null;
}
const entries = Array.isArray(data) ? data : (data?.results ?? data?.data ?? []);
let errors = 0;
for (const e of entries) {
  const fn = e.function ?? e.name ?? '(inconnue)';
  for (const i of e.issues ?? []) {
    const level = String(i.level ?? '').toLowerCase();
    const isErr = level === 'error';
    if (isErr) errors++;
    const parts = [
      `fonction: ${fn}`,
      `message: ${i.message}`,
      i.sqlState && `sqlState: ${i.sqlState}`,
      i.statement &&
        `instruction: ${typeof i.statement === 'string' ? i.statement : JSON.stringify(i.statement)}`,
      i.context && `contexte: ${i.context}`,
      i.query && `requête: ${typeof i.query === 'string' ? i.query : JSON.stringify(i.query)}`,
      i.hint && `indice: ${i.hint}`,
    ].filter(Boolean);
    note(isErr ? 'error' : 'warning', `lint SQL ${fn}`, esc(parts.join('\n')));
  }
}
if (!entries.length && r.status !== 0) {
  // sortie non JSON : republie le brut (30 dernières lignes)
  note(
    'error',
    'lint SQL (sortie brute)',
    esc(`${out}\n${r.stderr ?? ''}`.trim().split('\n').slice(-30).join('\n')),
  );
}
console.log(
  `lint SQL : ${errors} erreur(s), ${entries.length} fonction(s) signalée(s), exit CLI ${r.status}`,
);
console.log(out.slice(0, 20000));
process.exit(errors > 0 || r.status !== 0 ? 1 : 0);
