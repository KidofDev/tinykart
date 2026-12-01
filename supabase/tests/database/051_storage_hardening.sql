-- Storage : correctifs de l'audit (S4 quota net, S5 avatars bornés, S15 noms stricts).
begin;

select plan(10);

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;
create function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.dml(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function tests.dml(text) to authenticated;

insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000000a', 'a@test.local');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select public.sync_upsert('session', '0192f1c0-0000-7000-8000-000000000001', '{"startedAt":1,"summary":{}}', 10);
select public.sync_upsert('session', '0192f1c0-0000-7000-8000-000000000002', '{"startedAt":2,"summary":{}}', 10);
select public.sync_upsert('session', '0192f1c0-0000-7000-8000-000000000003', '{"startedAt":3,"summary":{}}', 10);
reset role;

-- ------------------------------------------------------------------ S4 : quota net au remplacement
-- o1 = 100 Mo, o2 = 1 octet : les AUTRES traces de o2 pèsent déjà 100 Mo, celles de o1 seulement 1 octet.
insert into storage.objects (bucket_id, name, metadata) values
  ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-000000000001.ckt', '{"size":104857600}'),
  ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-000000000002.ckt', '{"size":1}');

select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('traces', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-000000000003.ckt')$$,
  '42501', null, 'S4 : nouvelle trace refusée quand le quota est atteint');
select throws_ok($$update storage.objects set metadata = '{"size":5000000}'
  where name = '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-000000000002.ckt'$$,
  '42501', null, 'S4 : remplacer une petite trace quand le quota est atteint est refusé');
select is(tests.dml($$update storage.objects set metadata = '{"size":90000000}'
  where name = '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-000000000001.ckt'$$)::int, 1,
  'S4 : remplacer la grosse trace pour la réduire reste possible (taille nette)');
reset role;

-- ------------------------------------------------------------------ S15 : noms stricts
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('avatars', '00000000-0000-4000-8000-00000000000a/------------------------------------.webp')$$,
  '42501', null, 'S15 : un « uuid » fait de tirets est refusé (avatar)');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('traces', '00000000-0000-4000-8000-00000000000a/------------------------------------.ckt')$$,
  '42501', null, 'S15 : un « uuid » fait de tirets est refusé (trace)');

-- ------------------------------------------------------------------ S5 : 3 avatars au plus
select lives_ok($$insert into storage.objects (bucket_id, name) values
  ('avatars', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000e1.webp')$$, 'S5 : avatar 1');
select lives_ok($$insert into storage.objects (bucket_id, name) values
  ('avatars', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000e2.png')$$, 'S5 : avatar 2');
select lives_ok($$insert into storage.objects (bucket_id, name) values
  ('avatars', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000e3.jpg')$$, 'S5 : avatar 3');
select throws_ok($$insert into storage.objects (bucket_id, name) values
  ('avatars', '00000000-0000-4000-8000-00000000000a/0192f1c0-0000-7000-8000-0000000000e4.webp')$$,
  '42501', null, 'S5 : le 4e avatar est refusé');
reset role;

-- ------------------------------------------------------------------ S15 : orphelins
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'traces';
insert into storage.objects (bucket_id, name, created_at) values
  ('traces', '00000000-0000-4000-8000-00000000000a/.cache', now() - interval '3 days'),
  ('traces', '00000000-0000-4000-8000-00000000000a/valide.tmp', now() - interval '3 days');
set local role service_role;
select is(public.gc_enqueue_orphans(), 1, 'S15 : un nom commençant par « . » n''est jamais mis en file');
reset role;

select * from finish();
rollback;
