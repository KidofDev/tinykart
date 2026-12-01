/**
 * Génère `src/database.ts` (types Supabase du schéma `public`) SANS Docker.
 *
 *   node packages/db-types/scripts/gen-types.mjs           # écrit src/database.ts
 *   node packages/db-types/scripts/gen-types.mjs --check   # échoue si le fichier est périmé (CI)
 *
 * `supabase gen types` exige la pile locale (Docker). Ici on interroge le catalogue Postgres de la base
 * du harnais (stub + migrations, PGlite) et on écrit au même format que le générateur officiel :
 * `Database['public']` avec Tables (Row / Insert / Update / Relationships), Functions (Args /
 * Returns), Enums, CompositeTypes. En CI, `supabase gen types --lang typescript --local` peut être
 * comparé au résultat (les `Returns` d'une fonction `returns table` y sont identiques).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { format, resolveConfig } from 'prettier';

import { bootDatabase } from '../../../supabase/tests/harness/lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '..', 'src', 'database.ts');
const check = process.argv.includes('--check');

const db = await bootDatabase({ seed: false });

/** oid → { name, elem, kind } pour tous les types. */
const types = new Map();
for (const r of (
  await db.query(
    `select oid::int as oid, typname, typelem::int as elem, typtype, typcategory from pg_type`,
  )
).rows) {
  types.set(r.oid, { name: r.typname, elem: r.elem, kind: r.typtype, category: r.typcategory });
}

const SCALAR = {
  int2: 'number',
  int4: 'number',
  int8: 'number',
  float4: 'number',
  float8: 'number',
  numeric: 'number',
  oid: 'number',
  bool: 'boolean',
  text: 'string',
  varchar: 'string',
  bpchar: 'string',
  char: 'string',
  name: 'string',
  uuid: 'string',
  citext: 'string',
  bytea: 'string',
  date: 'string',
  time: 'string',
  timetz: 'string',
  timestamp: 'string',
  timestamptz: 'string',
  interval: 'unknown',
  json: 'Json',
  jsonb: 'Json',
  void: 'undefined',
};

function tsType(oid) {
  const t = types.get(oid);
  if (!t) return 'unknown';
  if (t.name.startsWith('_') && t.elem) return `${tsType(t.elem)}[]`; // tableau
  return SCALAR[t.name] ?? 'unknown'; // geography, geometry, domaines inconnus…
}

const q = (name) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : JSON.stringify(name));

// ---------------------------------------------------------------- tables
const tables = (
  await db.query(`
    select c.oid::int as oid, c.relname
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    order by c.relname`)
).rows;

let tablesTs = '';
for (const t of tables) {
  const cols = (
    await db.query(
      `select a.attname, a.atttypid::int as typid, a.attnotnull,
              (a.atthasdef or a.attidentity <> '' or a.attgenerated <> '') as has_default,
              (a.attgenerated <> '') as generated
         from pg_attribute a
        where a.attrelid = $1 and a.attnum > 0 and not a.attisdropped
        order by a.attnum`,
      [t.oid],
    )
  ).rows;
  const row = cols
    .map((c) => `${q(c.attname)}: ${tsType(c.typid)}${c.attnotnull ? '' : ' | null'}`)
    .join('; ');
  const ins = cols
    .filter((c) => !c.generated)
    .map((c) => {
      const optional = !c.attnotnull || c.has_default;
      return `${q(c.attname)}${optional ? '?' : ''}: ${tsType(c.typid)}${c.attnotnull ? '' : ' | null'}`;
    })
    .join('; ');
  const upd = cols
    .filter((c) => !c.generated)
    .map((c) => `${q(c.attname)}?: ${tsType(c.typid)}${c.attnotnull ? '' : ' | null'}`)
    .join('; ');

  const fks = (
    await db.query(
      `select con.conname, con.conrelid::regclass::text as rel, con.confrelid::regclass::text as frel,
              (select array_agg(a.attname order by k.ord) from unnest(con.conkey) with ordinality k(attnum, ord)
                 join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum) as cols,
              (select array_agg(a.attname order by k.ord) from unnest(con.confkey) with ordinality k(attnum, ord)
                 join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.attnum) as fcols,
              exists (select 1 from pg_index i where i.indrelid = con.conrelid and i.indisunique
                        and i.indnatts = cardinality(con.conkey)
                        and (select array_agg(x::int2 order by x) from unnest(string_to_array(i.indkey::text, ' ')) x)
                          = (select array_agg(x order by x) from unnest(con.conkey) x)) as one_to_one
         from pg_constraint con
        where con.conrelid = $1 and con.contype = 'f' order by con.conname`,
      [t.oid],
    )
  ).rows;
  const rels = fks
    .map(
      (f) =>
        `{ foreignKeyName: ${JSON.stringify(f.conname)}; columns: [${f.cols.map((c) => JSON.stringify(c)).join(', ')}]; isOneToOne: ${f.one_to_one}; referencedRelation: ${JSON.stringify(f.frel.replace(/^public\./, '').replace(/"/g, ''))}; referencedColumns: [${f.fcols.map((c) => JSON.stringify(c)).join(', ')}] }`,
    )
    .join(', ');

  tablesTs += `${q(t.relname)}: { Row: { ${row} }; Insert: { ${ins} }; Update: { ${upd} }; Relationships: [${rels}] };\n`;
}

// ---------------------------------------------------------------- fonctions
const funcs = (
  await db.query(`
    select p.oid::int as oid, p.proname, p.proretset, p.prorettype::int as rettype,
           p.pronargdefaults, p.proargnames, p.proargmodes,
           string_to_array(p.proargtypes::text, ' ') as intypes,
           p.proallargtypes::int[] as alltypes
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
      and p.prorettype <> 'trigger'::regtype
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
    order by p.proname, p.oid`)
).rows;

let functionsTs = '';
for (const f of funcs) {
  const ins = [];
  const outs = [];
  if (f.proargmodes && f.alltypes) {
    f.alltypes.forEach((typ, i) => {
      const mode = f.proargmodes[i];
      const name = f.proargnames?.[i] || `arg${i + 1}`;
      if (mode === 'i' || mode === 'b' || mode === 'v') ins.push({ name, typ });
      else outs.push({ name, typ });
    });
  } else {
    (f.intypes[0] === '' ? [] : f.intypes).forEach((typ, i) =>
      ins.push({ name: f.proargnames?.[i] || `arg${i + 1}`, typ: Number(typ) }),
    );
  }
  const firstDefault = ins.length - f.pronargdefaults;
  const args = ins.length
    ? `{ ${ins.map((a, i) => `${q(a.name)}${i >= firstDefault ? '?' : ''}: ${tsType(a.typ)}`).join('; ')} }`
    : 'Record<PropertyKey, never>';
  let returns;
  if (outs.length) {
    returns = `{ ${outs.map((o) => `${q(o.name)}: ${tsType(o.typ)}`).join('; ')} }[]`;
  } else {
    returns = tsType(f.rettype);
    if (f.proretset) returns = `${returns}[]`;
  }
  functionsTs += `${q(f.proname)}: { Args: ${args}; Returns: ${returns} };\n`;
}

const source = `// GÉNÉRÉ par packages/db-types/scripts/gen-types.mjs — ne pas modifier à la main.
// Source : schéma \`public\` après toutes les migrations de supabase/migrations/.
// Pour regénérer : \`npm run gen -w @chrono/db-types\` (CI : \`npm run gen:check -w @chrono/db-types\`).
//
// Rappels : \`public_tracks\` n'est lisible qu'en nommant les colonnes (jamais \`select *\`) et
// \`created_by\` / \`source_track_id\` n'y sont pas accessibles ; \`sessions.trace_*\` n'est écrit que par
// \`attach_trace\` ; \`profiles.username / is_public / avatar_path\` que par leurs RPC.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
${tablesTs}    };
    Views: { [_ in never]: never };
    Functions: {
${functionsTs}    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type DefaultSchema = Database['public'];

export type Tables<T extends keyof DefaultSchema['Tables']> = DefaultSchema['Tables'][T]['Row'];
export type TablesInsert<T extends keyof DefaultSchema['Tables']> =
  DefaultSchema['Tables'][T]['Insert'];
export type TablesUpdate<T extends keyof DefaultSchema['Tables']> =
  DefaultSchema['Tables'][T]['Update'];
export type Functions<T extends keyof DefaultSchema['Functions']> = DefaultSchema['Functions'][T];
`;

const config = (await resolveConfig(join(HERE, 'x.ts'))) ?? {};
const formatted = await format(source, { ...config, parser: 'typescript' });
await db.close();

if (check) {
  const current = readFileSync(OUT, 'utf8');
  if (current !== formatted) {
    console.error(
      'packages/db-types/src/database.ts est périmé : lancer `npm run gen -w @chrono/db-types`.',
    );
    process.exit(1);
  }
  console.log('database.ts à jour');
} else {
  writeFileSync(OUT, formatted);
  console.log(`écrit ${OUT} (${tables.length} tables, ${funcs.length} fonctions)`);
}
