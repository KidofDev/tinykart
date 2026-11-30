/**
 * Row Level Security intrusion test (qa) — no Docker: the migrations run in PGlite (Postgres WASM).
 *
 *   node --test supabase/tests/rls.test.mjs
 *
 * A minimal `auth` schema stands in for Supabase's: roles `anon` / `authenticated`, table
 * `auth.users`, `auth.uid()` reading `request.jwt.claim.sub`, and the default privileges Supabase
 * gives those roles on `public` (all tables and functions), so the migration's own REVOKEs are
 * what is under test. Each request runs in its own transaction with `set local role`.
 *
 * Two users A and B: for every table B can neither read, insert as A, update nor delete A's rows;
 * `anon` reaches nothing; `sync_upsert` ignores older writes; `delete_my_account` removes only the
 * caller (cascade); unauthenticated calls are refused.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const TABLES = ['profiles', 'tracks', 'sessions', 'laps', 'setups', 'karts'];
const USER_COL = { profiles: 'id' };
const ownerCol = (t) => USER_COL[t] ?? 'user_id';

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
`;

/** @type {PGlite} */
let db;

/** Runs `fn(tx)` as `role` (with `sub` as the JWT subject), always rolled back unless `commit`. */
async function as(role, sub, fn, { commit = true } = {}) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub ?? '']);
    await tx.exec(`set local role ${role}`);
    const r = await fn(tx);
    if (!commit) await tx.rollback();
    return r;
  });
}
const asUser = (sub, fn, opts) => as('authenticated', sub, fn, opts);

/** Expects the statement to fail; returns the Postgres error. */
async function rejects(promise, re) {
  try {
    await promise;
  } catch (e) {
    if (re) assert.match(String(e.message), re);
    return e;
  }
  assert.fail('expected the statement to be refused');
}

const upsert = (tx, entity, id, payload, updatedAt, deletedAt = null) =>
  tx
    .query(`select public.sync_upsert($1, $2, $3::jsonb, $4, $5) as ok`, [
      entity,
      id,
      JSON.stringify(payload),
      updatedAt,
      deletedAt,
    ])
    .then((r) => r.rows[0].ok);

const count = async (table, where = 'true', params = []) =>
  Number(
    (await db.query(`select count(*)::int as n from public.${table} where ${where}`, params))
      .rows[0].n,
  );

/** A complete data set for `uid`: profile, track, kart, session with laps + setup. */
async function seed(uid, tag, at = 10) {
  await asUser(uid, async (tx) => {
    assert.equal(await upsert(tx, 'profile', 'me', { firstName: tag, units: 'kmh' }, at), true);
    assert.equal(await upsert(tx, 'track', 't1', { name: `track ${tag}` }, at), true);
    assert.equal(await upsert(tx, 'kart', 'k1', { name: `kart ${tag}` }, at), true);
    assert.equal(
      await upsert(
        tx,
        'session',
        's1',
        {
          trackId: 't1',
          startedAt: 1000,
          summary: { name: `session ${tag}` },
          fixesGz: 'H4sI-fixes',
          laps: [
            { n: 1, timeMs: 51000 },
            { n: 2, timeMs: 50500 },
          ],
          setup: { notes: tag },
        },
        at,
      ),
      true,
    );
  });
}

before(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  for (const f of readdirSync(MIGRATIONS)
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  await db.query(`insert into auth.users (id, email) values ($1, 'a@test'), ($2, 'b@test')`, [
    A,
    B,
  ]);
  await seed(A, 'A');
});

after(async () => {
  await db?.close();
});

describe('schema', () => {
  test('RLS is enabled on every table', async () => {
    const r = await db.query(
      `select relname, relrowsecurity from pg_class
        where relnamespace = 'public'::regnamespace and relkind = 'r'`,
    );
    const map = Object.fromEntries(r.rows.map((x) => [x.relname, x.relrowsecurity]));
    for (const t of TABLES) assert.equal(map[t], true, `${t} without RLS`);
    assert.deepEqual(Object.keys(map).sort(), [...TABLES].sort(), 'unexpected public table');
  });

  test('sign-up creates the profile row (trigger)', async () => {
    assert.equal(await count('profiles', 'id = $1', [B]), 1);
  });

  test("A's seed is complete", async () => {
    for (const t of TABLES) assert.ok((await count(t, `${ownerCol(t)} = $1`, [A])) > 0, t);
  });
});

describe('user B against user A', () => {
  for (const t of TABLES) {
    test(`${t}: B reads none of A's rows`, async () => {
      const rows = await asUser(B, (tx) =>
        tx.query(`select * from public.${t} where ${ownerCol(t)} = $1`, [A]),
      );
      assert.equal(rows.rows.length, 0);
      const all = await asUser(B, (tx) => tx.query(`select ${ownerCol(t)} as o from public.${t}`));
      assert.ok(all.rows.every((x) => x.o === B));
    });

    test(`${t}: B updates none of A's rows`, async () => {
      const col =
        t === 'profiles'
          ? 'first_name'
          : t === 'laps'
            ? 'n'
            : t === 'sessions'
              ? 'summary'
              : 'data';
      const value = t === 'profiles' ? `'hacked'` : t === 'laps' ? 'n + 100' : `'{"hacked":true}'`;
      const r = await asUser(B, (tx) =>
        tx.query(`update public.${t} set ${col} = ${value} where ${ownerCol(t)} = $1`, [A]),
      );
      assert.equal(r.affectedRows ?? 0, 0);
    });

    test(`${t}: B deletes none of A's rows`, async () => {
      const before = await count(t, `${ownerCol(t)} = $1`, [A]);
      const r = await asUser(B, (tx) =>
        tx.query(`delete from public.${t} where ${ownerCol(t)} = $1`, [A]),
      );
      assert.equal(r.affectedRows ?? 0, 0);
      assert.equal(await count(t, `${ownerCol(t)} = $1`, [A]), before);
    });
  }

  test('B cannot insert rows in the name of A (every table)', async () => {
    const inserts = {
      profiles: [`insert into public.profiles (id) values ($1)`, [A]],
      tracks: [
        `insert into public.tracks (user_id, id, data, updated_at) values ($1, 'x', '{}', 1)`,
        [A],
      ],
      karts: [
        `insert into public.karts (user_id, id, data, updated_at) values ($1, 'x', '{}', 1)`,
        [A],
      ],
      sessions: [
        `insert into public.sessions (user_id, id, started_at, summary, updated_at) values ($1, 'x', 0, '{}', 1)`,
        [A],
      ],
      laps: [
        `insert into public.laps (user_id, session_id, n, data) values ($1, 's1', 99, '{}')`,
        [A],
      ],
      setups: [
        `insert into public.setups (user_id, session_id, data, updated_at) values ($1, 's1', '{}', 99)`,
        [A],
      ],
    };
    for (const t of TABLES) {
      const [sql, params] = inserts[t];
      await rejects(
        asUser(B, (tx) => tx.query(sql, params)),
        /row-level security|duplicate key/,
      );
    }
    assert.equal(await count('laps', 'user_id = $1 and n = 99', [A]), 0);
  });

  test('B cannot move his own row to A (update with check)', async () => {
    await asUser(B, (tx) => upsert(tx, 'track', 'mine', { name: 'B' }, 5));
    await rejects(
      asUser(B, (tx) => tx.query(`update public.tracks set user_id = $1 where id = 'mine'`, [A])),
      /row-level security/,
    );
    assert.equal(await count('tracks', 'user_id = $1', [A]), 1);
  });

  test("sync_upsert with A's ids writes B's own rows, never A's", async () => {
    await asUser(B, async (tx) => {
      assert.equal(await upsert(tx, 'track', 't1', { name: 'B wins?' }, 999), true);
      assert.equal(await upsert(tx, 'session', 's1', { summary: {}, laps: [] }, 999, 999), true);
    });
    const a = await db.query(`select data from public.tracks where user_id = $1 and id = 't1'`, [
      A,
    ]);
    assert.equal(a.rows[0].data.name, 'track A');
    assert.equal(await count('sessions', `user_id = $1 and deleted_at is null`, [A]), 1);
    assert.equal(await count('laps', 'user_id = $1', [A]), 2);
  });

  test('B cannot forge the server cursor', async () => {
    await asUser(B, (tx) =>
      tx.query(
        `insert into public.karts (user_id, id, data, updated_at, server_updated_at)
         values ($1, 'forged', '{}', 1, '2000-01-01')`,
        [B],
      ),
    );
    const r = await db.query(`select server_updated_at from public.karts where id = 'forged'`);
    assert.ok(new Date(r.rows[0].server_updated_at).getFullYear() > 2000);
  });
});

describe('anon and unauthenticated calls', () => {
  for (const t of TABLES) {
    test(`anon: ${t} is unreachable`, async () => {
      await rejects(
        as('anon', null, (tx) => tx.query(`select * from public.${t}`)),
        /permission denied/,
      );
      await rejects(
        as('anon', null, (tx) => tx.query(`delete from public.${t}`)),
        /permission denied/,
      );
    });
  }

  test('anon cannot call sync_upsert nor delete_my_account', async () => {
    await rejects(
      as('anon', A, (tx) => upsert(tx, 'track', 'x', {}, 1)),
      /permission denied/,
    );
    await rejects(
      as('anon', A, (tx) => tx.query(`select public.delete_my_account()`)),
      /permission denied/,
    );
    assert.equal(await count('tracks', `id = 'x'`), 0);
  });

  test('authenticated without a subject: sync_upsert and delete_my_account refused', async () => {
    const e = await rejects(
      asUser(null, (tx) => upsert(tx, 'track', 'x', {}, 1)),
      /not authenticated/,
    );
    assert.equal(e.code, '28000');
    await rejects(
      asUser(null, (tx) => tx.query(`select public.delete_my_account()`)),
      /not authenticated/,
    );
    assert.equal(Number((await db.query(`select count(*)::int n from auth.users`)).rows[0].n), 2);
  });

  test('authenticated without a subject reads nothing', async () => {
    for (const t of TABLES) {
      const r = await asUser(null, (tx) => tx.query(`select * from public.${t}`));
      assert.equal(r.rows.length, 0, t);
    }
  });

  test('unknown entity and over-long id are refused', async () => {
    await rejects(
      asUser(A, (tx) => upsert(tx, 'user', 'x', {}, 1)),
      /unknown entity/,
    );
    await rejects(
      asUser(A, (tx) => upsert(tx, 'track', 'x'.repeat(65), {}, 1)),
      /too long/,
    );
  });
});

describe('sync_upsert: last writer wins (client updated_at)', () => {
  const name = async (id) =>
    (
      await db.query(`select data->>'name' n from public.tracks where user_id = $1 and id = $2`, [
        A,
        id,
      ])
    ).rows[0]?.n;

  test('an older write is ignored, an equal one too, a newer one wins', async () => {
    await asUser(A, (tx) => upsert(tx, 'track', 'lww', { name: 'v100' }, 100));
    assert.equal(await asUser(A, (tx) => upsert(tx, 'track', 'lww', { name: 'old' }, 50)), false);
    assert.equal(await name('lww'), 'v100');
    assert.equal(await asUser(A, (tx) => upsert(tx, 'track', 'lww', { name: 'tie' }, 100)), false);
    assert.equal(await name('lww'), 'v100');
    assert.equal(await asUser(A, (tx) => upsert(tx, 'track', 'lww', { name: 'v200' }, 200)), true);
    assert.equal(await name('lww'), 'v200');
  });

  test('profile: older write ignored', async () => {
    await asUser(A, (tx) => upsert(tx, 'profile', 'me', { firstName: 'Old' }, 5));
    const r = await db.query(`select first_name from public.profiles where id = $1`, [A]);
    assert.equal(r.rows[0].first_name, 'A');
  });

  test('a tombstone wipes the content (fixes, laps, setup) and beats older edits', async () => {
    await asUser(A, (tx) =>
      upsert(
        tx,
        'session',
        'dead',
        {
          trackId: 't1',
          startedAt: 5,
          summary: { name: 'x' },
          fixesGz: 'gz',
          laps: [{ n: 1 }],
          setup: {},
        },
        100,
      ),
    );
    assert.equal(await asUser(A, (tx) => upsert(tx, 'session', 'dead', {}, 150, 150)), true);
    const s = await db.query(
      `select fixes_gz, summary, deleted_at from public.sessions where user_id = $1 and id = 'dead'`,
      [A],
    );
    assert.equal(s.rows[0].fixes_gz, null);
    assert.deepEqual(s.rows[0].summary, {});
    assert.equal(Number(s.rows[0].deleted_at), 150);
    assert.equal(await count('laps', `user_id = $1 and session_id = 'dead'`, [A]), 0);
    assert.equal(await count('setups', `user_id = $1 and session_id = 'dead'`, [A]), 0);
    // a late edit made before the deletion does not resurrect it
    assert.equal(
      await asUser(A, (tx) =>
        upsert(tx, 'session', 'dead', { summary: { name: 'late' }, laps: [{ n: 1 }] }, 120),
      ),
      false,
    );
    assert.equal(await count('laps', `user_id = $1 and session_id = 'dead'`, [A]), 0);
  });

  test('an edit without fixes keeps the stored fixes', async () => {
    await asUser(A, (tx) =>
      upsert(tx, 'session', 's1', { trackId: 't1', summary: { name: 'renamed' } }, 20),
    );
    const r = await db.query(
      `select fixes_gz, summary from public.sessions where user_id = $1 and id = 's1'`,
      [A],
    );
    assert.equal(r.rows[0].fixes_gz, 'H4sI-fixes');
    assert.equal(r.rows[0].summary.name, 'renamed');
  });
});

describe('delete_my_account', () => {
  test('deletes only the caller and all of its rows', async () => {
    await seed(B, 'B', 2000);
    const aBefore = Object.fromEntries(
      await Promise.all(TABLES.map(async (t) => [t, await count(t, `${ownerCol(t)} = $1`, [A])])),
    );
    await asUser(B, (tx) => tx.query(`select public.delete_my_account()`));
    const users = await db.query(`select id from auth.users order by id`);
    assert.deepEqual(
      users.rows.map((x) => x.id),
      [A],
    );
    for (const t of TABLES) {
      assert.equal(await count(t, `${ownerCol(t)} = $1`, [B]), 0, `${t}: B rows left`);
      assert.equal(await count(t, `${ownerCol(t)} = $1`, [A]), aBefore[t], `${t}: A rows touched`);
    }
  });

  test('authenticated users cannot delete auth.users directly', async () => {
    await rejects(
      asUser(A, (tx) => tx.query(`delete from auth.users where id = $1`, [A])),
      /permission denied/,
    );
  });
});
