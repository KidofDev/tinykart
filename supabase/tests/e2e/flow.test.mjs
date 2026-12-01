/**
 * Test de bout en bout du backend, contre la VRAIE pile locale (Docker) :
 *
 *   supabase start
 *   supabase functions serve &          # sans lui, les étapes « Edge Functions » sont ignorées
 *   eval "$(supabase status -o env | sed 's/^/export /')"
 *   SUPABASE_URL=$API_URL SUPABASE_PUBLISHABLE_KEY=$ANON_KEY SUPABASE_SECRET_KEY=$SERVICE_ROLE_KEY \
 *     node --import ./supabase/tests/e2e/register-ts.mjs --test supabase/tests/e2e/flow.test.mjs
 *
 * Variables lues : SUPABASE_URL ; SUPABASE_PUBLISHABLE_KEY
 * (ou SUPABASE_ANON_KEY) ; SUPABASE_SECRET_KEY (ou SUPABASE_SERVICE_ROLE_KEY) ;
 * E2E_REQUIRE_FUNCTIONS=1 pour échouer, au lieu d'ignorer, quand les Edge Functions ne répondent pas.
 * Sans SUPABASE_URL le fichier est ignoré proprement (CI sans pile).
 *
 * Scénario : inscription → push « hors ligne » (ids uuidv7, tours, kart de location, circuit publié)
 * → upload de la trace CKT1 + attach_trace → 2e appareil du même compte : sync_pull retrouve tout et
 * relit la trace → verify-lap → classement → delete-account → plus aucune ligne ni objet Storage.
 */
import assert from 'node:assert/strict';
import { randomFillSync } from 'node:crypto';
import { after, before, describe, test } from 'node:test';

import { createClient } from '@supabase/supabase-js';

import { uuidv7 } from '../../../app/src/lib/uuidv7.ts';
import {
  createDemoTrack,
  simulateSessionDetailed,
} from '../../functions/_shared/vendor/timing-core/index.ts';
import {
  decodeTraceFile,
  encodeTraceFile,
  sha256Hex,
} from '../../functions/_shared/vendor/trace-format/index.ts';

const URL_ = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const REQUIRE_FUNCTIONS = process.env.E2E_REQUIRE_FUNCTIONS === '1';
const enabled = Boolean(URL_ && ANON && SECRET);

const rnd = (n) => randomFillSync(new Uint8Array(n));
const newId = () => uuidv7(rnd);
const hex = (n) => Buffer.from(rnd(n)).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const noSession = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};

/** Tables rangées par utilisateur (miroir de supabase/functions/_shared/account-data.ts). */
const USER_TABLES = [
  ['profiles', 'id'],
  ['devices', 'user_id'],
  ['karts', 'user_id'],
  ['tracks', 'user_id'],
  ['sessions', 'user_id'],
  ['laps', 'user_id'],
  ['setups', 'user_id'],
  ['setup_presets', 'user_id'],
  ['lap_verifications', 'user_id'],
  ['friendships', 'user_low'],
  ['friendships', 'user_high'],
  ['live_sessions', 'owner_id'],
  ['live_session_members', 'user_id'],
  ['public_tracks', 'created_by'],
];

describe(
  'backend : de l’inscription à la suppression du compte',
  { skip: enabled ? false : 'SUPABASE_URL / clés absents : pas de pile locale' },
  () => {
    /** @type {import('@supabase/supabase-js').SupabaseClient} */
    let admin;
    let a; // appareil 1
    let b; // appareil 2, même compte
    let uid;
    let publicId = null;
    let publishedHere = false;
    let functionsUp = false;
    let accountDeleted = false;
    const email = `e2e-${Date.now()}-${hex(3)}@chrono.local`;
    const password = `E2e-${hex(8)}-Pw1`;

    // un circuit au bout du monde de tous les autres tests : pas de doublon (≤ 30 m) avec le catalogue
    const origin = { lat: 44 + (rnd(1)[0] / 255) * 4, lon: 1 + (rnd(1)[0] / 255) * 4 };
    const trackId = newId();
    const kartId = newId();
    const sessionId = newId();
    const track = createDemoTrack(origin, trackId, Date.now());
    const sim = simulateSessionDetailed({ track, laps: 4, hz: 25, lapTimeMs: 62000, seed: 7 });
    const fixes = sim.fixes.map((f) => ({ ...f, source: 'kartbox', hAcc: 1.2 }));
    const startedAt = Date.now() - 3_600_000;
    const laps = sim.lapTimesMs.map((timeMs, i) => ({
      n: i + 1,
      startT: sim.crossings[i],
      endT: sim.crossings[i + 1],
      timeMs,
      distanceM: sim.lapLengthM,
      sectorMs: sim.sectorTimesMs[i],
      maxSpeed: 28,
      minSpeed: 6,
      valid: true,
      fixRange: [0, 0],
    }));
    let traceFile;
    let traceSha;

    const ok = ({ data, error }, what) => {
      assert.equal(error, null, `${what} : ${error?.message ?? ''} ${error?.code ?? ''}`);
      return data;
    };
    const rpcErr = async (client, fn, args) => (await client.rpc(fn, args)).error;
    const callFunction = async (client, name, body) => {
      const { data } = await client.auth.getSession();
      const res = await fetch(`${URL_}/functions/v1/${name}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${data.session.access_token}`,
          apikey: ANON,
        },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* corps non JSON */
      }
      return { status: res.status, json, text };
    };

    before(async () => {
      admin = createClient(URL_, SECRET, noSession);
      try {
        const res = await fetch(`${URL_}/functions/v1/verify-lap`, { method: 'OPTIONS' });
        functionsUp = res.status !== 404 && res.status < 500;
      } catch {
        functionsUp = false;
      }
      if (REQUIRE_FUNCTIONS)
        assert.equal(functionsUp, true, 'Edge Functions injoignables (supabase functions serve ?)');
    });

    after(async () => {
      // ménage si le scénario s'est arrêté en route
      if (uid && !accountDeleted) await admin.auth.admin.deleteUser(uid);
      if (publicId && publishedHere) await admin.from('public_tracks').delete().eq('id', publicId);
    });

    test('inscription : compte confirmé, connexion de l’appareil 1', async () => {
      const created = ok(
        await admin.auth.admin.createUser({ email, password, email_confirm: true }),
        'createUser',
      );
      uid = created.user.id;
      a = createClient(URL_, ANON, noSession);
      const s = ok(await a.auth.signInWithPassword({ email, password }), 'signIn');
      assert.equal(s.user.id, uid);
      // le déclencheur d'inscription a créé le profil (privé, sans pseudo)
      const p = ok(
        await a.from('profiles').select('id,is_public,username').eq('id', uid).single(),
        'profil',
      );
      assert.deepEqual([p.is_public, p.username], [false, null]);
    });

    test('push « hors ligne » : circuit publié, kart de location, session et tours', async () => {
      const t0 = Date.now() - 60_000;
      const first = ok(
        await a.rpc('sync_push', {
          p_changes: [
            { entity: 'track', id: trackId, updated_at: t0, payload: { ...track, source: 'user' } },
          ],
        }),
        'sync_push (circuit)',
      );
      assert.equal(first[0].status, 'applied');

      // publication dans le catalogue : le circuit personnel n'est PAS modifié, le client met le lien lui-même
      const pub = ok(await a.rpc('publish_track', { p_track_id: trackId }), 'publish_track');
      publicId = pub.public_track_id;
      publishedHere = pub.status === 'created';
      assert.match(publicId, /^[0-9a-f-]{36}$/);

      const t1 = Date.now();
      const batch = ok(
        await a.rpc('sync_push', {
          p_changes: [
            {
              entity: 'track',
              id: trackId,
              updated_at: t1,
              payload: { ...track, source: 'user', publicTrackId: publicId, updatedAt: t1 },
            },
            {
              entity: 'kart',
              id: kartId,
              updated_at: t1,
              payload: {
                id: kartId,
                name: 'Kart de location n°12',
                kind: 'rental',
                kartType: 'rental',
                rentalNumber: '12',
                centerTrackId: publicId,
                createdAt: t1,
              },
            },
            {
              entity: 'session',
              id: sessionId,
              updated_at: t1,
              payload: {
                trackId,
                startedAt,
                summary: {
                  id: sessionId,
                  trackId,
                  startedAt,
                  endedAt: startedAt + 300_000,
                  source: 'kartbox',
                  lapCount: laps.length,
                  bestLapMs: Math.min(...laps.map((l) => l.timeMs)),
                  theoreticalBestMs: null,
                  consistency: null,
                  setup: { kartId },
                  name: 'E2E',
                },
                laps,
                gps: { rateHz: 25, quality: 'good', hAccMedianM: 1.2 },
              },
            },
            {
              entity: 'profile',
              id: 'me',
              updated_at: t1,
              payload: { firstName: 'E2E', units: 'kmh', language: 'fr' },
            },
          ],
        }),
        'sync_push (lot)',
      );
      assert.deepEqual(
        batch.map((r) => r.status),
        ['applied', 'applied', 'applied', 'applied'],
        JSON.stringify(batch),
      );

      // rejouer le lot : sans effet
      const replay = ok(
        await a.rpc('sync_push', {
          p_changes: [
            { entity: 'kart', id: kartId, updated_at: t1, payload: { id: kartId, name: 'x' } },
          ],
        }),
        'rejeu',
      );
      assert.equal(replay[0].status, 'stale');

      const row = ok(
        await a
          .from('sessions')
          .select('lap_count,best_lap_ms,gps_quality')
          .eq('id', sessionId)
          .single(),
        'session',
      );
      assert.deepEqual([row.lap_count, row.best_lap_ms, row.gps_quality], [4, 62000, 'good']);
    });

    test('trace : upload CKT1 dans le Storage puis attach_trace', async () => {
      traceFile = await encodeTraceFile({ fixes, imu: [] });
      traceSha = await sha256Hex(traceFile);
      const path = `${uid}/${sessionId}.ckt`;
      const up = await a.storage.from('traces').upload(path, traceFile, {
        contentType: 'application/octet-stream',
        upsert: true,
      });
      assert.equal(up.error, null, `upload : ${up.error?.message}`);

      // un autre utilisateur ne peut rien écrire dans ce dossier (RLS Storage)
      const intruder = await createClient(URL_, ANON, noSession)
        .storage.from('traces')
        .upload(`${uid}/${newId()}.ckt`, traceFile, { contentType: 'application/octet-stream' });
      assert.notEqual(
        intruder.error,
        null,
        'un anonyme ne doit pas pouvoir écrire dans le dossier d’un utilisateur',
      );

      const wrong = await rpcErr(a, 'attach_trace', {
        p_session_id: sessionId,
        p_sha256: traceSha,
        p_bytes: traceFile.length + 1,
        p_fix_count: fixes.length,
      });
      assert.match(wrong?.message ?? '', /size_mismatch/);

      ok(
        await a.rpc('attach_trace', {
          p_session_id: sessionId,
          p_sha256: traceSha,
          p_bytes: traceFile.length,
          p_fix_count: fixes.length,
          p_imu_count: 0,
          p_format: 'ckt1',
        }),
        'attach_trace',
      );
      const s = ok(
        await a
          .from('sessions')
          .select('trace_path,trace_sha256,trace_bytes')
          .eq('id', sessionId)
          .single(),
        'session',
      );
      assert.deepEqual(
        [s.trace_path, s.trace_sha256, s.trace_bytes],
        [path, traceSha, traceFile.length],
      );
    });

    test('2e appareil, même compte : sync_pull retrouve tout et relit la trace', async () => {
      b = createClient(URL_, ANON, noSession);
      ok(await b.auth.signInWithPassword({ email, password }), 'signIn (appareil 2)');
      // fenêtre de stabilité du curseur : 10 s
      await sleep(11_000);
      const pull = ok(await b.rpc('sync_pull', { p_cursors: {}, p_limit: 500 }), 'sync_pull');
      assert.equal(pull.reset_required, false);
      assert.equal(pull.has_more, false);
      const by = (e) => pull.changes.filter((c) => c.entity === e);
      assert.equal(by('track').length, 1);
      assert.equal(by('track')[0].data.publicTrackId, publicId);
      assert.equal(by('kart')[0].data.rentalNumber, '12');
      assert.equal(by('profile')[0].data.firstName, 'E2E');
      const s = by('session')[0];
      assert.equal(s.id, sessionId);
      assert.equal(s.data.laps.length, laps.length);
      assert.deepEqual(
        s.data.laps.map((l) => l.timeMs),
        laps.map((l) => l.timeMs),
      );
      assert.equal(s.data.gps.quality, 'good');
      assert.equal(s.data.trace.sha256, traceSha);
      assert.equal(s.data.trace.fixCount, fixes.length);

      // le curseur reçu ne renvoie plus rien
      const again = ok(
        await b.rpc('sync_pull', { p_cursors: pull.cursors, p_limit: 500 }),
        'sync_pull (suite)',
      );
      assert.equal(again.changes.length, 0);

      // l'appareil 2 télécharge la trace, identique octet pour octet, et la décode
      const dl = await b.storage.from('traces').download(s.data.trace.path);
      assert.equal(dl.error, null, `download : ${dl.error?.message}`);
      const bytes = new Uint8Array(await dl.data.arrayBuffer());
      assert.equal(await sha256Hex(bytes), traceSha);
      const back = await decodeTraceFile(bytes);
      assert.equal(back.fixes.length, fixes.length);
    });

    /**
     * Storage croisé : le compte B (`c`) ne peut ni lire, ni écraser, ni supprimer la trace et l'avatar
     * de A, ni écrire dans son dossier ; les objets de A restent intacts (contrôle en admin).
     */
    async function storageIsolation(c) {
      const tracePath = `${uid}/${sessionId}.ckt`;
      // A dépose un avatar (petit PNG) dans son dossier
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
        'base64',
      );
      const avatarPath = `${uid}/${newId()}.png`;
      const upA = await a.storage
        .from('avatars')
        .upload(avatarPath, png, { contentType: 'image/png' });
      assert.equal(upA.error, null, `avatar de A : ${upA.error?.message}`);

      // --- traces (bucket privé) : lecture, liste, écrasement, suppression, nouvel envoi
      const list = await c.storage.from('traces').list(uid);
      assert.ok(list.error || list.data.length === 0, 'B ne doit pas lister le dossier de A');
      const over = await c.storage.from('traces').upload(tracePath, Buffer.from('piraté'), {
        contentType: 'application/octet-stream',
        upsert: true,
      });
      assert.notEqual(over.error, null, 'B ne doit pas écraser la trace de A');
      const rm = await c.storage.from('traces').remove([tracePath]);
      assert.ok(rm.error || rm.data.length === 0, 'B ne doit pas supprimer la trace de A');
      const fresh = await c.storage
        .from('traces')
        .upload(`${uid}/${newId()}.ckt`, traceFile, { contentType: 'application/octet-stream' });
      assert.notEqual(fresh.error, null, 'B ne doit pas écrire dans le dossier traces/<uid de A>/');

      // --- avatars (bucket public en lecture par URL, mais écriture et liste réservées au propriétaire)
      const aList = await c.storage.from('avatars').list(uid);
      assert.ok(aList.error || aList.data.length === 0, 'B ne doit pas lister les avatars de A');
      const aOver = await c.storage.from('avatars').upload(avatarPath, png, {
        contentType: 'image/png',
        upsert: true,
      });
      assert.notEqual(aOver.error, null, 'B ne doit pas écraser l avatar de A');
      const aRm = await c.storage.from('avatars').remove([avatarPath]);
      assert.ok(aRm.error || aRm.data.length === 0, 'B ne doit pas supprimer l avatar de A');
      const aNew = await c.storage
        .from('avatars')
        .upload(`${uid}/${newId()}.png`, png, { contentType: 'image/png' });
      assert.notEqual(aNew.error, null, 'B ne doit pas écrire dans le dossier avatars/<uid de A>/');

      // --- les objets de A sont intacts (lecture en admin) : trace identique, avatar présent
      const t = await admin.storage.from('traces').download(tracePath);
      assert.equal(t.error, null, `trace de A disparue : ${t.error?.message}`);
      assert.equal(await sha256Hex(new Uint8Array(await t.data.arrayBuffer())), traceSha);
      const av = await admin.storage.from('avatars').list(uid);
      assert.equal(av.error, null);
      assert.deepEqual(
        av.data.map((o) => `${uid}/${o.name}`),
        [avatarPath],
      );
      // et A les relit toujours
      const own = await a.storage.from('traces').download(tracePath);
      assert.equal(own.error, null, 'A doit toujours lire sa trace');
    }

    test('isolation : un autre compte ne voit rien de ces données', async () => {
      const otherEmail = `e2e-other-${Date.now()}-${hex(3)}@chrono.local`;
      const created = ok(
        await admin.auth.admin.createUser({ email: otherEmail, password, email_confirm: true }),
        'createUser (autre)',
      );
      try {
        const c = createClient(URL_, ANON, noSession);
        ok(await c.auth.signInWithPassword({ email: otherEmail, password }), 'signIn (autre)');
        const s = ok(await c.from('sessions').select('id').eq('id', sessionId), 'sessions');
        assert.equal(s.length, 0);
        const dl = await c.storage.from('traces').download(`${uid}/${sessionId}.ckt`);
        assert.notEqual(dl.error, null);
        await storageIsolation(c);
        // le catalogue public, lui, est lisible (colonnes nommées)
        const pt = ok(
          await c.from('public_tracks').select('id,name').eq('id', publicId),
          'public_tracks',
        );
        assert.equal(pt.length, 1);
        const cb = await c.from('public_tracks').select('created_by').eq('id', publicId);
        assert.notEqual(cb.error, null, 'created_by ne doit pas être lisible');
      } finally {
        await admin.auth.admin.deleteUser(created.user.id);
      }
    });

    test('verify-lap : les tours sont recalculés et vérifiés', async (t) => {
      if (!functionsUp) return t.skip('Edge Functions non servies');
      const r = await callFunction(a, 'verify-lap', { sessionId });
      assert.equal(r.status, 200, r.text);
      assert.deepEqual([r.json.verified, r.json.rejected], [laps.length, 0], r.text);
      assert.equal(r.json.publicTrackId, publicId);
      const v = ok(
        await a
          .from('lap_verifications')
          .select('lap_n,status,time_ms,rental_number,kart_type')
          .eq('session_id', sessionId)
          .order('lap_n'),
        'lap_verifications',
      );
      assert.equal(v.length, laps.length);
      assert.ok(
        v.every(
          (x) => x.status === 'verified' && x.rental_number === '12' && x.kart_type === 'rental',
        ),
      );
      // un client ne peut pas se fabriquer une vérification
      const forged = await a.from('lap_verifications').insert({
        user_id: uid,
        session_id: sessionId,
        lap_n: 99,
        public_track_id: publicId,
        geometry_version: 1,
        status: 'verified',
        time_ms: 1000,
        driven_at: new Date().toISOString(),
        trace_sha256: traceSha,
        algo_version: 'x',
      });
      assert.notEqual(forged.error, null);
    });

    test('classement : pseudo public, tour vérifié en tête', async (t) => {
      if (!functionsUp) return t.skip('Edge Functions non servies');
      const username = `e2e_${hex(4)}`;
      ok(await a.rpc('set_username', { p_username: username }), 'set_username');
      ok(await a.rpc('set_profile_visibility', { p_public: true }), 'set_profile_visibility');
      const board = ok(await a.rpc('get_leaderboard', { p_track: publicId }), 'get_leaderboard');
      assert.equal(board.length, 1);
      assert.deepEqual(
        [board[0].rank, board[0].username, board[0].time_ms, board[0].is_me],
        [1, username, 62000, true],
      );
      assert.deepEqual(Object.keys(board[0]).sort(), [
        'driven_at',
        'is_friend',
        'is_me',
        'kart_type',
        'rank',
        'time_ms',
        'username',
      ]);
      // le deuxième appareil, hors ligne côté amis, voit le même classement (profil public)
      const other = createClient(URL_, ANON, noSession);
      const email2 = `e2e-viewer-${Date.now()}-${hex(3)}@chrono.local`;
      const viewer = ok(
        await admin.auth.admin.createUser({ email: email2, password, email_confirm: true }),
        'createUser (lecteur)',
      );
      try {
        ok(await other.auth.signInWithPassword({ email: email2, password }), 'signIn (lecteur)');
        const seen = ok(
          await other.rpc('get_leaderboard', { p_track: publicId }),
          'get_leaderboard (lecteur)',
        );
        assert.deepEqual(
          seen.map((r) => [r.username, r.is_me]),
          [[username, false]],
        );
      } finally {
        await admin.auth.admin.deleteUser(viewer.user.id);
      }
    });

    test('export des données (portabilité) : JSON complet et liens de traces', async (t) => {
      if (!functionsUp) return t.skip('Edge Functions non servies');
      const r = await callFunction(a, 'export-data', {});
      assert.equal(r.status, 200, r.text);
      assert.equal(r.json.format, 'chrono-karting-export');
      assert.deepEqual(r.json.tablesNotPresent, [], 'toutes les tables doivent exister');
      assert.ok(r.json.tables.sessions.count >= 1, r.text);
      assert.ok(r.json.traces.links.length >= 1, 'au moins un lien de trace signé');
    });

    test('suppression du compte : plus aucune ligne, plus aucun objet', async () => {
      if (functionsUp) {
        const r = await callFunction(a, 'delete-account', { confirm: true });
        assert.equal(r.status, 200, r.text);
        assert.equal(r.json.verified, true, r.text);
        assert.ok(
          Object.values(r.json.tables).every((n) => n === 0),
          r.text,
        );
        assert.ok(r.json.storage.traces.removed >= 1, r.text);
        assert.ok(r.json.storage.avatars.removed >= 1, r.text);
      } else {
        // repli sans Edge Functions : la RPC v1 supprime l'utilisateur ; les fichiers sont mis en file
        ok(await a.rpc('delete_my_account'), 'delete_my_account');
      }
      accountDeleted = true;

      const gone = await admin.auth.admin.getUserById(uid);
      assert.ok(gone.error || !gone.data?.user, 'l’utilisateur Auth doit avoir disparu');
      for (const [table, col] of USER_TABLES) {
        const { count, error } = await admin
          .from(table)
          .select('*', { count: 'exact', head: true })
          .eq(col, uid);
        assert.equal(error, null, `${table} : ${error?.message}`);
        assert.equal(count, 0, `${table}.${col} : des lignes restent`);
      }
      if (functionsUp) {
        for (const bucket of ['traces', 'avatars']) {
          const list = await admin.storage.from(bucket).list(uid, { limit: 10 });
          assert.equal(list.error, null);
          assert.equal(
            list.data.filter((o) => o.id !== null).length,
            0,
            `${bucket} : des fichiers restent`,
          );
        }
      }
      // le circuit publié reste au catalogue, sans lien vers son auteur
      const pt = ok(
        await admin.from('public_tracks').select('id,created_by').eq('id', publicId).single(),
        'public_tracks',
      );
      assert.equal(pt.created_by, null);

      // l'ancien jeton ne donne plus accès à rien
      const me = await a.auth.getUser();
      assert.notEqual(me.error, null, 'getUser doit échouer pour un compte supprimé');
    });
  },
);
