-- Storage : buckets, politiques (traces / avatars), quotas, file de suppression et RPC serveur.
-- Passe à l'identique dans le harnais PGlite (npm run test:db) et dans `supabase test db`.
begin;

select plan(48);

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('role', 'authenticated', true);
end $$;

create function tests.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('role', 'anon', true);
end $$;

create function tests.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('role', 'service_role', true);
end $$;

create function tests.dml(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function tests.dml(text) to anon, authenticated, service_role;

-- ------------------------------------------------------------------ deux pilotes et leurs sessions
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@test.local'),
  ('00000000-0000-4000-8000-00000000000b', 'b@test.local');

select tests.as_user('00000000-0000-4000-8000-00000000000a');
select public.sync_upsert('session', '0192f1c0-0000-7000-8000-00000000000a',
  '{"startedAt":1000,"summary":{"name":"A1"}}', 10);
select public.sync_upsert('session', '0192f1c0-0000-7000-8000-0000000000a2',
  '{"startedAt":2000,"summary":{"name":"A2 supprimée"}}', 10);
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select public.sync_upsert('session', '0192f1c0-0000-7000-8000-00000000000b',
  '{"startedAt":3000,"summary":{"name":"B1"}}', 10);
reset role;

-- A2 est supprimée (tombe)
update public.sessions set deleted_at = 20, updated_at = 20
  where user_id = '00000000-0000-4000-8000-00000000000a' and id = '0192f1c0-0000-7000-8000-0000000000a2';

-- ------------------------------------------------------------------ buckets
select is((select public from storage.buckets where id = 'traces'), false, 'traces : privé');
select is((select file_size_limit from storage.buckets where id = 'traces'), 5242880::bigint, 'traces : 5 Mo max');
select is((select allowed_mime_types from storage.buckets where id = 'traces'),
  array['application/octet-stream'], 'traces : application/octet-stream seulement');
select is((select public from storage.buckets where id = 'avatars'), true, 'avatars : lecture publique');
select is((select file_size_limit from storage.buckets where id = 'avatars'), 524288::bigint, 'avatars : 512 Ko max');
select is((select allowed_mime_types from storage.buckets where id = 'avatars'),
  array['image/webp', 'image/jpeg', 'image/png'], 'avatars : webp, jpeg, png');
select ok((select relrowsecurity from pg_class where oid = 'storage.objects'::regclass), 'RLS active sur storage.objects');

-- ------------------------------------------------------------------ traces : écriture
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner)
    values ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-00000000000a.ckt',
            '00000000-0000-4000-8000-00000000000a')$$,
  'A envoie la trace de sa session');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000ff.ckt')$$,
  '42501', null, 'A ne peut pas envoyer une trace sans session');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000a2.ckt')$$,
  '42501', null, 'A ne peut pas envoyer une trace pour une session supprimée');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-00000000000b.ckt')$$,
  '42501', null, 'A ne peut pas envoyer une trace pour la session de B');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('traces', '00000000-0000-4000-8000-00000000000b/0192f1c0-0000-7000-8000-00000000000b.ckt')$$,
  '42501', null, 'A n''écrit pas dans le dossier de B');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-00000000000a.txt')$$,
  '42501', null, 'extension autre que .ckt refusée');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('traces', '00000000-0000-4000-8000-00000000000a/sous/0192f1c0-0000-7000-8000-00000000000a.ckt')$$,
  '42501', null, 'sous-dossier refusé');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('traces', 'fichier.ckt')$$,
  '42501', null, 'fichier à la racine refusé');

-- ------------------------------------------------------------------ traces : lecture / modification
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select lives_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('traces', '00000000-0000-4000-8000-00000000000b/0192f1c0-0000-7000-8000-00000000000b.ckt')$$,
  'B envoie la trace de sa session');
select is((select count(*)::int from storage.objects where bucket_id = 'traces'), 1,
  'B ne voit que sa trace');
select is((select count(*)::int from storage.objects
           where bucket_id = 'traces' and name like '00000000-0000-4000-8000-00000000000a/%'), 0,
  'B ne voit pas les traces de A');
select is(
  tests.dml($$update storage.objects set metadata = '{"size":1}' where bucket_id = 'traces'
              and name like '00000000-0000-4000-8000-00000000000a/%'$$),
  0::bigint, 'B ne modifie pas la trace de A');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is((select count(*)::int from storage.objects where bucket_id = 'traces'), 1, 'A ne voit que sa trace');
select is(
  tests.dml($$update storage.objects set metadata = '{"size":42}'
              where bucket_id = 'traces' and name like '00000000-0000-4000-8000-00000000000a/%'$$),
  1::bigint, 'A remplace sa trace (update)');
select tests.as_anon();
select is((select count(*)::int from storage.objects where bucket_id in ('traces', 'avatars')), 0,
  'anonyme : aucune lecture de fichiers');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-00000000000a.ckt')$$,
  '42501', null, 'anonyme : aucune écriture');

-- ------------------------------------------------------------------ traces : quota de 100 Mo
reset role;
insert into storage.objects (bucket_id, name, metadata)
  values ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000a9.ckt',
          '{"size": 104857600}');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select public.sync_upsert('session', '0192f1c0-0000-7000-8000-0000000000a3', '{"startedAt":4000,"summary":{}}', 30);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000a3.ckt')$$,
  '42501', null, 'quota de 100 Mo atteint : nouvelle trace refusée');
reset role;
select throws_ok(
  $$delete from storage.objects where bucket_id = 'traces'$$,
  '42501', null, 'la suppression directe en SQL est refusée (il faut passer par l''API Storage)');

-- ------------------------------------------------------------------ avatars
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('avatars', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000e1.webp')$$,
  'A envoie son avatar');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('avatars', '00000000-0000-4000-8000-00000000000b/0192f1c0-0000-7000-8000-0000000000e2.webp')$$,
  '42501', null, 'A ne dépose pas d''avatar chez B');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('avatars', '00000000-0000-4000-8000-00000000000a/mon-avatar.webp')$$,
  '42501', null, 'nom d''avatar non aléatoire refusé');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('avatars', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000e3.gif')$$,
  '42501', null, 'extension gif refusée');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'), 0,
  'B ne liste pas les avatars de A');
select is(
  tests.dml($$update storage.objects set metadata = '{"x":1}' where bucket_id = 'avatars'$$),
  0::bigint, 'B ne modifie pas l''avatar de A');
reset role;

-- ------------------------------------------------------------------ RPC serveur : droits
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok($$select public.api_hit_rate_limit('00000000-0000-4000-8000-00000000000a', 'x', 5, 60)$$,
  '42501', null, 'authenticated ne peut pas appeler api_hit_rate_limit');
select throws_ok($$select * from public.gc_claim_deletions(10)$$,
  '42501', null, 'authenticated ne peut pas réserver la file de suppression');
select throws_ok($$select public.gc_enqueue_orphans()$$,
  '42501', null, 'authenticated ne peut pas lancer la détection d''orphelins');
select tests.as_anon();
select throws_ok($$select public.gc_ack_deletions('{1}', '[]')$$,
  '42501', null, 'anonyme ne peut pas acquitter la file');
reset role;

-- ------------------------------------------------------------------ RPC serveur : limite de débit
select tests.as_service();
select is((select public.api_hit_rate_limit('00000000-0000-4000-8000-00000000000a', 'export', 2, 3600)),
  true, 'appel 1/2 permis');
select is((select public.api_hit_rate_limit('00000000-0000-4000-8000-00000000000a', 'export', 2, 3600)),
  true, 'appel 2/2 permis');
select is((select public.api_hit_rate_limit('00000000-0000-4000-8000-00000000000a', 'export', 2, 3600)),
  false, 'appel 3/2 refusé');
select is((select public.api_hit_rate_limit('00000000-0000-4000-8000-00000000000a', 'autre', 2, 3600)),
  true, 'autre action : compteur indépendant');
select is((select public.api_hit_rate_limit('00000000-0000-4000-8000-00000000000b', 'export', 2, 3600)),
  true, 'autre utilisateur : compteur indépendant');
select throws_ok($$select public.api_hit_rate_limit('00000000-0000-4000-8000-00000000000a', 'x', 0, 60)$$,
  '22023', null, 'paramètres invalides refusés');

-- ------------------------------------------------------------------ file de suppression
reset role;
insert into private.storage_deletions (bucket, path, reason, attempts) values
  ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000c1.ckt', 'test', 0),
  ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000c2.ckt', 'test', 0),
  ('avatars', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000c3.webp', 'test', 10);
select tests.as_service();
select is((select count(*)::int from public.gc_claim_deletions(10)), 2,
  'réserve les lignes (celle à 10 tentatives est écartée)');
reset role;
select is((select attempts from private.storage_deletions where path like '%c1.ckt'), 1,
  'une tentative de plus est comptée');
create temp table ids as
  select (select id from private.storage_deletions where path like '%c1.ckt') as ok_id,
         (select id from private.storage_deletions where path like '%c2.ckt') as ko_id;
grant select on ids to service_role;
select tests.as_service();
select public.gc_ack_deletions(
  array[(select ok_id from ids)],
  jsonb_build_array(jsonb_build_object('id', (select ko_id from ids), 'error', 'boom')));
reset role;
select is((select count(*)::int from private.storage_deletions where path like '%c1.ckt'), 0,
  'ligne acquittée retirée de la file');
select is((select last_error from private.storage_deletions where path like '%c2.ckt'), 'boom',
  'échec : erreur conservée pour un nouvel essai');

-- ------------------------------------------------------------------ orphelins
reset role;
update public.sessions set trace_path = '00000000-0000-4000-8000-00000000000b/0192f1c0-0000-7000-8000-00000000000b.ckt'
  where id = '0192f1c0-0000-7000-8000-00000000000b';
update public.profiles set avatar_path = '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000e1.webp'
  where id = '00000000-0000-4000-8000-00000000000a';
delete from private.storage_deletions;
insert into storage.objects (bucket_id, name, created_at) values
  ('traces', '00000000-0000-4000-8000-00000000000b/0192f1c0-0000-7000-8000-0000000000d1.ckt', now() - interval '3 days'),
  ('traces', '00000000-0000-4000-8000-00000000000b/0192f1c0-0000-7000-8000-0000000000d2.ckt', now() - interval '1 hour'),
  ('avatars', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000d3.webp', now() - interval '3 days');
update storage.objects set created_at = now() - interval '3 days'
  where name in ('00000000-0000-4000-8000-00000000000b/0192f1c0-0000-7000-8000-00000000000b.ckt',
                 '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000e1.webp');
select tests.as_service();
select is(public.gc_enqueue_orphans(), 2, 'deux orphelins mis en file');
select is(public.gc_enqueue_orphans(), 0, 'idempotent : rien de plus au second passage');
reset role;
select is((select array_agg(path order by path) from private.storage_deletions),
  array['00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000d3.webp',
        '00000000-0000-4000-8000-00000000000b/0192f1c0-0000-7000-8000-0000000000d1.ckt'],
  'seuls l''ancienne trace sans session et l''ancien avatar remplacé sont en file');

select * from finish();
rollback;
