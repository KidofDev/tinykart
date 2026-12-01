// Lint SQL lisible sans compte GitHub : lance `supabase db lint` en JSON et publie, pour chaque
// entrée de niveau `error` (et `warning`), la fonction, le message complet, le contexte et la requête
// en annotations (::error:: / ::warning::). Échoue si au moins une erreur. Aucune dépendance.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const log = `${process.env.RUNNER_TEMP ?? tmpdir()}/db-lint.json`;
const r = spawnSync(
  'supabase',
  [
    'db',
    'lint',
    '--schema',
    // nos schémas seulement : le code tiers (PostGIS dans `extensions`…) n'est pas le nôtre
    'public,private',
    '--level',
    'warning',
    '--fail-on',
    'error',
    '--output-format',
    'json',
  ],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);
const out = `${r.stdout ?? ''}`;
writeFileSync(log, out + (r.stderr ? `\n--- stderr ---\n${r.stderr}` : ''));
// Tronque AVANT d'échapper (sinon on couperait au milieu d'un `%25`), puis échappe %, \r et \n.
const esc = (s, max = 3000) =>
  String(s ?? '')
    .slice(0, max)
    .replace(/%/g, '%25')
    .replace(/\r/g, '')
    .replace(/\n/g, '%0A');
// Dans un titre, `:` et `,` sont aussi des séparateurs de propriétés : on les échappe.
const escTitle = (s) => esc(s, 120).replace(/:/g, '%3A').replace(/,/g, '%2C');
const note = (level, title, msg) => console.log(`::${level} title=${escTitle(title)}::${msg}`);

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
if (r.error) note('error', 'lint SQL (lancement impossible)', esc(r.error.message));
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
// Sortie brute : `::stop-commands::` neutralise toute commande de workflow qu'elle contiendrait.
const token = `stop-${Math.random().toString(36).slice(2)}`;
console.log(`::stop-commands::${token}`);
console.log(out.slice(0, 20000));
console.log(`::${token}::`);
process.exit(errors > 0 || r.status !== 0 || r.error ? 1 : 0);
