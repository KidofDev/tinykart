// Comparaison NON BLOQUANTE de deux fichiers de types Supabase (schéma `public`) :
//   node scripts/backend/compare-db-types.mjs <commité> <généré par `supabase gen types`>
// Extrait les noms (tables, vues, fonctions, enums, colonnes de `Row`) et affiche un
// `::warning::` GitHub pour chaque différence. Sort toujours en 0 : le blocage reste
// `npm run gen:check -w @chrono/db-types` (générateur PGlite de l'agent db).
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const KEY = /^\s*"?([A-Za-z_]\w*)"?\??:\s*(.*)$/;
const SECTIONS = ['Tables', 'Views', 'Functions', 'Enums'];

export function extractNames(text) {
  const names = new Set();
  const stack = []; // clés des blocs ouverts
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\/\/.*$/, '');
    const m = KEY.exec(line);
    const opens = (line.match(/\{/g) ?? []).length;
    const closes = (line.match(/\}/g) ?? []).length;
    const path = m ? [...stack, m[1]] : null;
    if (path) {
      // chemin attendu : Database? > public > Section > nom [> Row > colonne]
      const i = path.indexOf('public');
      const p = i < 0 ? [] : path.slice(i);
      if (p[0] === 'public' && SECTIONS.includes(p[1])) {
        if (p.length === 3) names.add(`${p[1]}.${p[2]}`);
        else if (p.length === 5 && p[3] === 'Row') names.add(`${p[1]}.${p[2]}.${p[4]}`);
      }
    }
    if (opens > closes) {
      for (let i = 0; i < opens - closes; i++) stack.push(m && i === 0 ? m[1] : '');
    } else if (closes > opens) {
      for (let i = 0; i < closes - opens; i++) stack.pop();
    }
  }
  return names;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [a, b] = process.argv.slice(2);
  if (!a || !b) {
    console.log('usage: compare-db-types.mjs <commité> <généré>');
    process.exit(0);
  }
  const A = extractNames(readFileSync(a, 'utf8'));
  const B = extractNames(readFileSync(b, 'utf8'));
  const onlyA = [...A].filter((n) => !B.has(n)).sort();
  const onlyB = [...B].filter((n) => !A.has(n)).sort();
  console.log(`commité : ${A.size} noms ; supabase gen types : ${B.size} noms`);
  for (const n of onlyA)
    console.log(`::warning::Dans ${a} mais pas dans supabase gen types : ${n}`);
  for (const n of onlyB)
    console.log(`::warning::Dans supabase gen types mais pas dans ${a} : ${n}`);
  if (!onlyA.length && !onlyB.length) console.log('Mêmes noms de tables, colonnes, fonctions.');
  else
    console.log(
      'Différences non bloquantes : le blocage reste `npm run gen:check -w @chrono/db-types`.',
    );
}
