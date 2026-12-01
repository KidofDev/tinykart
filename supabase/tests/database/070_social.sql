-- Pseudo, profil public, avatar, recherche, amis et blocages.
begin;

select plan(69);

create schema tests;
grant usage on schema tests to anon, authenticated;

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

create function tests.rename_n(n int) returns void language plpgsql as $$
declare i int;
begin
  for i in 1..n loop
    perform public.set_username('Alice' || i);
  end loop;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@test.local'),
  ('00000000-0000-4000-8000-00000000000b', 'b@test.local'),
  ('00000000-0000-4000-8000-00000000000c', 'c@test.local'),
  ('00000000-0000-4000-8000-00000000000d', 'd@test.local'),
  ('00000000-0000-4000-8000-00000000000e', 'e@test.local');
-- C : pseudo mais profil privé ; D : profil public
update public.profiles set username = 'Alicia', first_name = 'Claire' where id = '00000000-0000-4000-8000-00000000000c';
update public.profiles set username = 'Dora', is_public = true where id = '00000000-0000-4000-8000-00000000000d';

-- ================================================================== pseudo
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok($$select public.set_username('ab')$$, 'P0001', 'invalid_username', 'pseudo trop court');
select throws_ok($$select public.set_username('a b c')$$, 'P0001', 'invalid_username', 'pseudo avec espaces');
select throws_ok($$select public.set_username('Admin')$$, 'P0001', 'invalid_username', 'nom réservé (sans casse)');
select throws_ok($$select public.set_username(repeat('x', 21))$$, 'P0001', 'invalid_username', 'pseudo de plus de 20 caractères');
select throws_ok($$select public.set_username('Dora')$$, 'P0001', 'username_taken', 'pseudo déjà pris');
select throws_ok($$select public.set_username('dORA')$$, 'P0001', 'username_taken', 'pseudo pris, sans tenir compte de la casse');
select is(public.set_username('Alice'), 'Alice', 'pseudo accepté');
select is((select username from public.profiles where id = '00000000-0000-4000-8000-00000000000a'), 'Alice',
          'pseudo enregistré');
select lives_ok($$select public.set_username('ALICE')$$, 'changer la casse de son propre pseudo');
select throws_ok($$select tests.rename_n(11)$$, 'P0001', 'rate_limited', 'pseudo : 10 changements par jour au plus');


-- ================================================================== visibilité et lecture croisée
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select throws_ok($$select public.set_profile_visibility(true)$$, 'P0001', 'username_required',
  'profil public : exige un pseudo');
select is(public.set_profile_visibility(false), false, 'profil privé : toujours possible');
select is((select count(*)::int from public.profiles where id <> '00000000-0000-4000-8000-00000000000b'), 0,
          'B ne lit le profil (prénom, niveau…) de personne d''autre');
select public.set_username('Bob');
select is(public.set_profile_visibility(true), true, 'profil public avec pseudo');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(public.set_profile_visibility(true), true, 'A passe son profil en public');

-- ================================================================== recherche
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is((select array_agg(username order by username) from public.search_public_profiles('ali')), array['ALICE'],
          'recherche : profils publics seulement (Alicia, privée, est absente)');
select is((select array_agg(username order by username) from public.search_public_profiles('DOR')), array['Dora'],
          'recherche : sans tenir compte de la casse');
select is((select count(*)::int from public.search_public_profiles('bob')), 0, 'recherche : jamais moi-même');
select is((select count(*)::int from public.search_public_profiles('%%%')), 0, 'recherche : les jokers LIKE sont neutralisés');
select throws_ok($$select * from public.search_public_profiles('al')$$, 'P0001', 'invalid', 'recherche : préfixe de 3 caractères minimum');
select is((select count(*)::int from public.search_public_profiles('ali') where avatar_path is not null), 0,
          'recherche : pseudo et avatar seulement (2 colonnes)');

-- ================================================================== avatar
reset role;
insert into storage.buckets (id, name) values ('avatars', 'avatars') on conflict (id) do nothing;
insert into storage.objects (bucket_id, name, metadata) values
  ('avatars', '00000000-0000-4000-8000-00000000000a/11111111-1111-4111-8111-111111111111.webp', '{"size": 10}'),
  ('avatars', '00000000-0000-4000-8000-00000000000a/22222222-2222-4222-8222-222222222222.png', '{"size": 10}'),
  ('avatars', '00000000-0000-4000-8000-00000000000b/33333333-3333-4333-8333-333333333333.png', '{"size": 10}');
delete from private.storage_deletions;
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok($$select public.set_avatar('x.png')$$, 'P0001', 'invalid', 'avatar : chemin non conforme');
select throws_ok($$select public.set_avatar('00000000-0000-4000-8000-00000000000b/33333333-3333-4333-8333-333333333333.png')$$,
  'P0001', 'invalid', 'avatar : pas dans le dossier d''un autre');
select throws_ok($$select public.set_avatar('00000000-0000-4000-8000-00000000000a/44444444-4444-4444-8444-444444444444.png')$$,
  'P0001', 'not_found', 'avatar : le fichier doit exister');
select is(public.set_avatar('00000000-0000-4000-8000-00000000000a/11111111-1111-4111-8111-111111111111.webp'),
          '00000000-0000-4000-8000-00000000000a/11111111-1111-4111-8111-111111111111.webp', 'avatar : enregistré');
select public.set_avatar('00000000-0000-4000-8000-00000000000a/22222222-2222-4222-8222-222222222222.png');
reset role;
select is((select array_agg(path) from private.storage_deletions where reason = 'avatar_replaced'),
          array['00000000-0000-4000-8000-00000000000a/11111111-1111-4111-8111-111111111111.webp'],
          'avatar remplacé : l''ancien fichier est mis en file de suppression');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select public.set_avatar(null);
select is((select avatar_path from public.profiles where id = '00000000-0000-4000-8000-00000000000a'), null, 'avatar retiré');
reset role;
select is((select count(*)::int from private.storage_deletions where reason = 'avatar_replaced'), 2,
          'avatar retiré : le fichier part en file de suppression');

-- ================================================================== amis
select tests.as_user('00000000-0000-4000-8000-00000000000e');
select throws_ok($$select public.request_friend('Alice')$$, 'P0001', 'username_required', 'demande : il faut avoir un pseudo');

select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok($$select public.request_friend('personne')$$, 'P0001', 'not_found', 'demande : pseudo inconnu');
select throws_ok($$select public.request_friend('Alicia')$$, 'P0001', 'not_found', 'demande : profil privé introuvable par pseudo');
select throws_ok($$select public.request_friend('alice')$$, 'P0001', 'self', 'demande : pas à soi-même');
select is(public.request_friend('Bob'), 'pending', 'demande envoyée');
select is(public.request_friend('bob'), 'pending', 'demande répétée : sans effet');
select is((select row(username, status, direction)::text from public.list_friends()), '(Bob,pending,outgoing)',
          'liste : demande sortante');

select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is((select row(username, status, direction)::text from public.list_friends()), '(ALICE,pending,incoming)',
          'liste : demande entrante');
select throws_ok($$select public.respond_friend_request('00000000-0000-4000-8000-00000000000c', true)$$,
  'P0001', 'not_found', 'réponse : pas de demande de ce pilote');
select lives_ok($$select public.respond_friend_request('00000000-0000-4000-8000-00000000000a', true)$$, 'demande acceptée');
select is((select row(status, direction)::text from public.list_friends()), '(accepted,mutual)', 'liste : amis (côté B)');
select throws_ok($$select public.respond_friend_request('00000000-0000-4000-8000-00000000000a', true)$$,
  'P0001', 'not_found', 'réponse : déjà traitée');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is((select row(status, direction)::text from public.list_friends()), '(accepted,mutual)', 'liste : amis (côté A)');
select throws_ok($$select public.request_friend('Bob')$$, 'P0001', 'already_friends', 'demande : déjà amis');

-- demande croisée : acceptée d'office
select tests.as_user('00000000-0000-4000-8000-00000000000d');
select is(public.request_friend('alice'), 'pending', 'D demande A');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(public.request_friend('Dora'), 'accepted', 'A demande D qui avait déjà demandé : amis');

-- refus : la ligne disparaît
select tests.as_user('00000000-0000-4000-8000-00000000000c');
select is(public.request_friend('Bob'), 'pending', 'C demande B');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select lives_ok($$select public.respond_friend_request('00000000-0000-4000-8000-00000000000c', false)$$, 'B refuse');
select is((select count(*)::int from public.friendships where '00000000-0000-4000-8000-00000000000c' in (user_low, user_high)),
          0, 'refus : plus aucune ligne');

-- retirer un ami
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select lives_ok($$select public.remove_friend('00000000-0000-4000-8000-00000000000d')$$, 'A retire D');
select is((select count(*)::int from public.list_friends() where username = 'Dora'), 0, 'D n''est plus dans la liste');

-- écritures directes interdites
select throws_ok($$insert into public.friendships (user_low, user_high, requested_by, status)
  values ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000c',
          '00000000-0000-4000-8000-00000000000a', 'accepted')$$, '42501', null, 'amis : insertion directe refusée');
select throws_ok($$update public.friendships set status = 'pending'$$, '42501', null, 'amis : modification directe refusée');

-- blocage : invisible pour le bloqué
select lives_ok($$select public.block_user('00000000-0000-4000-8000-00000000000a')$$, 'blocage : soi-même, sans effet ni erreur');
select lives_ok($$select public.block_user('00000000-0000-4000-8000-0000000000ff')$$, 'blocage : uuid inconnu, silencieux (aucun oracle d''existence)');
select lives_ok($$select public.block_user('00000000-0000-4000-8000-00000000000b')$$, 'A bloque B');
select is((select row(username, status, direction)::text from public.list_friends()), '(Bob,blocked,outgoing)',
          'blocage : visible de celui qui bloque');
select is((select count(*)::int from public.friendships where status = 'blocked'), 1, 'blocage : ligne lisible par A');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is((select count(*)::int from public.list_friends()), 0, 'blocage : invisible pour le bloqué (liste)');
select is((select count(*)::int from public.friendships), 0, 'blocage : invisible pour le bloqué (table)');
select throws_ok($$select public.request_friend('Alice')$$, 'P0001', 'not_found', 'blocage : le bloqué ne peut pas redemander (rien n''est révélé)');
select is((select count(*)::int from public.search_public_profiles('ali')), 0, 'blocage : le bloqué ne trouve plus A en recherche');
select lives_ok($$select public.unblock_user('00000000-0000-4000-8000-00000000000a')$$, 'le bloqué ne peut pas lever le blocage…');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is((select count(*)::int from public.friendships where status = 'blocked'), 1, '… le blocage tient');
select is((select count(*)::int from public.search_public_profiles('bob')), 0, 'blocage : A ne trouve plus B en recherche');
select lives_ok($$select public.unblock_user('00000000-0000-4000-8000-00000000000b')$$, 'A débloque B');
select is((select count(*)::int from public.friendships), 0, 'déblocage : la ligne est supprimée');

-- anon
select tests.as_anon();
select throws_ok($$select public.request_friend('Alice')$$, '42501', null, 'anon : request_friend refusé');
select throws_ok($$select public.list_friends()$$, '42501', null, 'anon : list_friends refusé');
select throws_ok($$select public.set_username('Anon')$$, '42501', null, 'anon : set_username refusé');
select throws_ok($$select * from public.friendships$$, '42501', null, 'anon : friendships illisible');

select * from finish();
rollback;
