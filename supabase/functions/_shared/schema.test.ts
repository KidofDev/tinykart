// Valide les requêtes des fonctions contre le schéma réel (`@chrono/db-types`, généré depuis les
// migrations). Les autres tests simulent la base : sans ce test, une colonne inexistante n'est
// vue qu'en production (cf. audit S16 : `setups` triée par une colonne `id` qui n'existe pas).
import { assert } from '@std/assert';
import { USER_TABLES } from './account-data.ts';
import { SESSION_COLUMNS } from '../export-data/handler.ts';
import { SELECTS } from '../verify-lap/handler.ts';

const source = await Deno.readTextFile(
  new URL('../../../packages/db-types/src/database.ts', import.meta.url),
);

/** Colonnes de `Row` pour chaque table de `public` (bloc multiligne ou sur une ligne). */
function tableRows(): Map<string, Set<string>> {
  const tables = source.slice(source.indexOf('Tables: {'), source.indexOf('Views:'));
  const out = new Map<string, Set<string>>();
  const re = /\n {6}([a-z0-9_]+): \{\n {8}Row: \{([\s\S]*?)\};?\n {8}Insert:/g;
  for (const m of tables.matchAll(re)) {
    const body = (m[2] as string).replace(/\}\s*,?\s*$/, '');
    const cols = new Set([...body.matchAll(/(?:^|[\s{;])([a-z0-9_]+)\??:/g)].map((c) => c[1]!));
    out.set(m[1] as string, cols);
  }
  return out;
}

const rows = tableRows();

function mustHave(table: string, cols: string[], what: string) {
  const known = rows.get(table);
  assert(known, `table inconnue du schéma : ${table} (${what})`);
  for (const c of cols) assert(known.has(c), `${table}.${c} n'existe pas (${what})`);
}

const cols = (list: string) => list.split(',').map((c) => c.trim());

Deno.test('le schéma est lu (garde-fou du test lui-même)', () => {
  assert(rows.size >= 12, `seulement ${rows.size} tables lues`);
  assert(rows.get('setups')?.has('session_id'));
  assert(!rows.get('setups')?.has('id'));
});

Deno.test('USER_TABLES : tables, colonnes propriétaire et tri existent', () => {
  for (const t of USER_TABLES) {
    mustHave(t.table, t.columns, 'propriétaire');
    mustHave(t.table, t.orderBy, 'orderBy');
    if (t.select) mustHave(t.table, cols(t.select), 'select');
  }
});

Deno.test('export-data : colonnes de sessions et blobs v1', () => {
  mustHave('sessions', cols(SESSION_COLUMNS), 'SESSION_COLUMNS');
  mustHave(
    'sessions',
    ['fixes_gz', 'imu_gz', 'user_id', 'id', 'trace_path', 'deleted_at'],
    'legacy',
  );
});

Deno.test('export-data : filtre des amitiés', () => {
  mustHave('friendships', ['status', 'blocked_by'], 'exportFilter');
});

Deno.test('verify-lap : colonnes lues et écrites existent', () => {
  for (const [table, list] of Object.entries(SELECTS)) mustHave(table, cols(list), 'SELECTS');
  mustHave('sessions', ['user_id', 'id'], 'filtres');
  mustHave('tracks', ['user_id', 'id'], 'filtres');
  mustHave('laps', ['user_id', 'session_id'], 'filtres');
  mustHave('karts', ['user_id', 'id'], 'filtres');
  mustHave('profiles', ['id'], 'filtres');
});

Deno.test('RPC appelées par les fonctions : présentes dans le schéma', () => {
  const functions = source.slice(source.indexOf('Functions: {'));
  for (const rpc of ['api_hit_rate_limit', 'record_verifications', 'gc_claim_deletions']) {
    assert(new RegExp(`\\n {6}${rpc}: \\{`).test(functions), `rpc ${rpc} absente du schéma`);
  }
});

Deno.test(
  'migrations : une seule migration par version (sinon `supabase start` échoue)',
  async () => {
    const dir = new URL('../../migrations/', import.meta.url);
    const names: string[] = [];
    for await (const e of Deno.readDir(dir))
      if (e.isFile && e.name.endsWith('.sql')) names.push(e.name);
    const versions = names.map((n) => n.split('_')[0]!);
    for (const [i, v] of versions.entries()) {
      assert(/^\d{14}$/.test(v), `${names[i]} : la version doit avoir 14 chiffres`);
    }
    const dup = versions.filter((v, i) => versions.indexOf(v) !== i);
    assert(dup.length === 0, `versions en double : ${[...new Set(dup)].join(', ')}`);
  },
);

Deno.test(
  'migrations : create extension de pg_cron / pg_net précède leur premier usage',
  async () => {
    const dir = new URL('../../migrations/', import.meta.url);
    const names: string[] = [];
    for await (const e of Deno.readDir(dir))
      if (e.isFile && e.name.endsWith('.sql')) names.push(e.name);
    names.sort();
    for (const [ext, usage] of [
      ['pg_cron', /\bcron\.schedule\(/],
      ['pg_net', /\bnet\.http_post\(/],
    ] as const) {
      let created = false;
      for (const name of names) {
        const sql = (await Deno.readTextFile(new URL(name, dir)))
          .split('\n')
          .filter((l) => !l.trimStart().startsWith('--'))
          .join('\n');
        if (
          new RegExp(String.raw`create\s+extension\s+(if\s+not\s+exists\s+)?${ext}\b`, 'i').test(
            sql,
          )
        ) {
          created = true;
        }
        assert(created || !usage.test(sql), `${name} utilise ${ext} avant son create extension`);
      }
      assert(created, `${ext} n'est créée par aucune migration`);
    }
  },
);
