-- API de synchronisation v2 : sync_push (lots, idempotence, dernier modifié gagne, isolation des
-- erreurs, quotas, tombes), sync_pull (curseurs, pagination, fenêtre de stabilité, reset),
-- attach_trace, compatibilité sync_upsert v1, file de suppression Storage.
begin;

select plan(89);

-- ------------------------------------------------------------------ aides (annulées par le rollback)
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

-- le résultat du dernier sync_push, relu par les assertions
create function tests.push(batch jsonb) returns void language plpgsql as $$
begin
  perform set_config('tests.r', public.sync_push(batch)::text, true);
end $$;
create function tests.r() returns jsonb language sql stable as $$
  select current_setting('tests.r')::jsonb
$$;
-- statut / erreur du i-ème élément du dernier lot
create function tests.st(i int) returns text language sql stable as $$
  select tests.r() -> i ->> 'status'
$$;
create function tests.er(i int) returns text language sql stable as $$
  select tests.r() -> i ->> 'error'
$$;

-- tire toutes les pages d'un pull : { ids: ["entité:id", …], calls: n }
create function tests.pull_all(lim int) returns jsonb language plpgsql as $$
declare
  cur jsonb := '{}';
  r jsonb;
  ids jsonb := '[]';
  n int := 0;
begin
  loop
    r := public.sync_pull(cur, lim);
    n := n + 1;
    ids := ids || coalesce((select jsonb_agg((c ->> 'entity') || ':' || (c ->> 'id'))
                            from jsonb_array_elements(r -> 'changes') c), '[]');
    cur := cur || (r -> 'cursors');
    exit when not (r ->> 'has_more')::boolean or n > 50;
  end loop;
  return jsonb_build_object('ids', ids, 'calls', n);
end $$;

-- vieillit les lignes de 1 minute (fenêtre de stabilité de sync_pull : 10 s) ; à appeler en postgres
create function tests.age() returns void language plpgsql as $$
begin
  alter table public.profiles disable trigger profiles_touch;
  alter table public.tracks disable trigger tracks_touch;
  alter table public.karts disable trigger karts_touch;
  alter table public.sessions disable trigger sessions_touch;
  alter table public.devices disable trigger devices_touch;
  alter table public.setup_presets disable trigger setup_presets_touch;
  update public.profiles set server_updated_at = server_updated_at - interval '1 minute';
  update public.tracks set server_updated_at = server_updated_at - interval '1 minute';
  update public.karts set server_updated_at = server_updated_at - interval '1 minute';
  update public.sessions set server_updated_at = server_updated_at - interval '1 minute';
  update public.devices set server_updated_at = server_updated_at - interval '1 minute';
  update public.setup_presets set server_updated_at = server_updated_at - interval '1 minute';
  alter table public.profiles enable trigger profiles_touch;
  alter table public.tracks enable trigger tracks_touch;
  alter table public.karts enable trigger karts_touch;
  alter table public.sessions enable trigger sessions_touch;
  alter table public.devices enable trigger devices_touch;
  alter table public.setup_presets enable trigger setup_presets_touch;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@test.local'),
  ('00000000-0000-4000-8000-00000000000b', 'b@test.local'),
  ('00000000-0000-4000-8000-00000000000c', 'c@test.local');

-- ================================================================== sync_push
select tests.as_user('00000000-0000-4000-8000-00000000000a');

select tests.push($j$[
  {"entity":"track","id":"aaaa0001-0000-4000-8000-000000000001","updated_at":100,
   "payload":{"name":"Piste","start":{"a":{"lat":50.0,"lon":5.0},"b":{"lat":50.0001,"lon":5.0001}},"lengthM":900}},
  {"entity":"kart","id":"aaaa0002-0000-4000-8000-000000000001","updated_at":100,"payload":{"name":"Kart 1"}},
  {"entity":"session","id":"aaaa0003-0000-4000-8000-000000000001","updated_at":100,
   "payload":{"trackId":"aaaa0001-0000-4000-8000-000000000001","startedAt":1700000000000,
              "summary":{"name":"S1","bestLapMs":51000,"lapCount":2,"setup":{"notes":"réglage"}},
              "laps":[{"n":1,"timeMs":51000},{"n":2,"timeMs":52000}]}},
  {"entity":"profile","id":"me","updated_at":100,
   "payload":{"firstName":"Alice","level":"regular","units":"kmh","language":"fr"}},
  {"entity":"device","id":"aaaa0004-0000-4000-8000-000000000001","updated_at":100,
   "payload":{"serial":"SN-1","name":"Boîtier","hwRev":2,"fwVersion":"1.2.3","protocolVersion":2,"features":5,"lastSeenAt":1700000000000}},
  {"entity":"setup_preset","id":"aaaa0005-0000-4000-8000-000000000001","updated_at":100,
   "payload":{"name":"Pluie","kartId":"aaaa0002-0000-4000-8000-000000000001","values":{"tyrePressureFrontBar":0.8}}}
]$j$);

select is(jsonb_array_length(tests.r()), 6, 'sync_push : un résultat par élément');
select is((select string_agg(distinct e ->> 'status', ',') from jsonb_array_elements(tests.r()) e),
          'applied', 'sync_push : six entités appliquées');
select ok((tests.r() -> 0 ->> 'server_updated_at') is not null, 'sync_push : curseur serveur renvoyé');
select is(tests.r() -> 1 ->> 'id', 'aaaa0002-0000-4000-8000-000000000001', 'sync_push : l''id est renvoyé');
select is((select count(*)::int from public.laps where session_id = 'aaaa0003-0000-4000-8000-000000000001'),
          2, 'sync_push : tours de la session écrits');
select is((select count(*)::int from public.setups where session_id = 'aaaa0003-0000-4000-8000-000000000001'),
          1, 'sync_push : réglage legacy écrit pour l''export v1');
select is((select row(first_name, language)::text from public.profiles
           where id = '00000000-0000-4000-8000-00000000000a'), '(Alice,fr)', 'sync_push : profil et langue');
select is((select row(serial, hw_rev, fw_version, features)::text from public.devices), '(SN-1,2,1.2.3,5)',
          'sync_push : boîtier');
select is((select "values" ->> 'tyrePressureFrontBar' from public.setup_presets), '0.8', 'sync_push : préréglage');

-- idempotence
select tests.push($j$[
  {"entity":"track","id":"aaaa0001-0000-4000-8000-000000000001","updated_at":100,"payload":{"name":"Piste"}},
  {"entity":"kart","id":"aaaa0002-0000-4000-8000-000000000001","updated_at":100,"payload":{"name":"Kart 1"}},
  {"entity":"session","id":"aaaa0003-0000-4000-8000-000000000001","updated_at":100,
   "payload":{"summary":{},"laps":[{"n":1,"timeMs":1}]}}
]$j$);
select is((select string_agg(distinct e ->> 'status', ',') from jsonb_array_elements(tests.r()) e),
          'stale', 'rejouer un lot : tout est « stale »');
select is((select count(*)::int from public.laps where session_id = 'aaaa0003-0000-4000-8000-000000000001'),
          2, 'rejouer un lot ne touche pas aux tours');
select ok((tests.r() -> 0 ->> 'server_updated_at') is not null, 'stale : renvoie quand même le curseur');

-- dernier modifié gagne
select tests.push($j$[
  {"entity":"track","id":"aaaa0001-0000-4000-8000-000000000001","updated_at":50,"payload":{"name":"ancien"}},
  {"entity":"track","id":"aaaa0001-0000-4000-8000-000000000001","updated_at":200,"payload":{"name":"récent"}}
]$j$);
select is(tests.st(0) || ',' || tests.st(1), 'stale,applied', 'plus ancien : stale ; plus récent : appliqué');
select is((select name from public.tracks where id = 'aaaa0001-0000-4000-8000-000000000001'), 'récent',
          'la version la plus récente est conservée');

-- erreurs par élément, sans annuler les autres
select tests.push($j$[
  {"entity":"track","id":"pas-un-uuid","updated_at":100,"payload":{}},
  {"entity":"kart","id":"aaaa0002-0000-4000-8000-000000000002","updated_at":100,"payload":{"name":"K2"}},
  {"entity":"nope","id":"aaaa0002-0000-4000-8000-000000000003","updated_at":100,"payload":{}},
  {"entity":"kart","id":"aaaa0002-0000-4000-8000-000000000004","updated_at":100},
  {"entity":"kart","id":"aaaa0002-0000-4000-8000-000000000005","updated_at":"x","payload":{}},
  {"entity":"kart","id":"aaaa0002-0000-4000-8000-000000000006","updated_at":0,"payload":{}},
  {"entity":"kart","id":"aaaa0002-0000-4000-8000-000000000007","updated_at":1.5,"payload":{}},
  {"entity":"kart","id":"aaaa0002-0000-4000-8000-000000000008","updated_at":99999999999999,"payload":{}},
  {"entity":"kart","id":"aaaa0002-0000-4000-8000-000000000009","updated_at":100,"deleted_at":100},
  {"entity":"kart","id":"aaaa0002-0000-4000-8000-00000000000a","updated_at":100,"deleted_at":-5,"payload":{}},
  {"entity":"kart","id":"AAAA0002-0000-4000-8000-00000000000B","updated_at":100,"payload":{}},
  42
]$j$);
select is(jsonb_array_length(tests.r()), 12, 'lot mêlé : un résultat par élément');
select is(tests.st(0) || '/' || tests.er(0), 'rejected/invalid', 'id non UUID : invalid');
select is(tests.st(1), 'applied', 'un élément invalide n''empêche pas le suivant');
select is(tests.st(2) || '/' || tests.er(2), 'rejected/unknown_entity', 'entité inconnue');
select is(tests.st(3) || '/' || tests.er(3), 'rejected/invalid', 'payload absent sans tombe : invalid');
select is(tests.st(4) || '/' || tests.er(4), 'rejected/invalid', 'updated_at illisible : invalid');
select is(tests.st(5) || '/' || tests.er(5), 'rejected/invalid', 'updated_at nul : invalid');
select is(tests.st(6) || '/' || tests.er(6), 'rejected/invalid', 'updated_at non entier : invalid');
select is(tests.st(7) || '/' || tests.er(7), 'rejected/clock_skew', 'horloge dans le futur : clock_skew');
select is(tests.st(8), 'applied', 'une tombe n''a pas besoin de payload');
select is(tests.st(9) || '/' || tests.er(9), 'rejected/invalid', 'deleted_at négatif : invalid');
select is(tests.st(10) || '/' || tests.er(10), 'rejected/invalid', 'UUID en majuscules : invalid');
select is(tests.st(11) || '/' || tests.er(11), 'rejected/unknown_entity', 'élément non objet : unknown_entity');
select is((select count(*)::int from public.karts where id like 'aaaa0002-0000-4000-8000-00000000000%'
           and id in ('aaaa0002-0000-4000-8000-000000000002', 'aaaa0002-0000-4000-8000-000000000009')),
          2, 'seuls les éléments valides sont écrits');

select tests.push($j$[
  {"entity":"device","id":"aaaa0004-0000-4000-8000-000000000002","updated_at":100,"payload":{"name":"sans numéro"}},
  {"entity":"device","id":"aaaa0004-0000-4000-8000-000000000003","updated_at":100,
   "payload":{"serial":"SN-3","fwVersion":"v1","hwRev":999}},
  {"entity":"setup_preset","id":"aaaa0005-0000-4000-8000-000000000002","updated_at":100,"payload":{"name":""}}
]$j$);
select is(tests.st(0) || '/' || tests.er(0), 'rejected/invalid', 'boîtier sans numéro de série : invalid');
select is(tests.st(1), 'applied', 'boîtier : valeurs hors plage ignorées');
select is((select row(fw_version, hw_rev)::text from public.devices where serial = 'SN-3'), '(,)',
          'boîtier : version et révision illisibles → NULL');
select is(tests.st(2) || '/' || tests.er(2), 'rejected/invalid', 'préréglage sans nom : invalid');

-- erreurs du lot entier
select throws_ok($$select public.sync_push('{"a":1}')$$, 'P0001', 'invalid', 'sync_push : un lot non tableau est refusé');
select throws_ok($$select public.sync_push((select jsonb_agg('{}'::jsonb) from generate_series(1, 101)))$$,
  'P0001', 'too_large', 'sync_push : plus de 100 éléments refusés');
select throws_ok($$select public.sync_push((select jsonb_build_array(jsonb_build_object('payload', repeat('x', 1100000)))))$$,
  'P0001', 'too_large', 'sync_push : plus de 1 Mo refusé');
select tests.push($j$[{"entity":"kart","id":"aaaa0002-0000-4000-8000-0000000000f1","updated_at":100,
  "payload":{"name":"x"}, "pad":"y"}]$j$);
select is(tests.st(0), 'applied', 'sync_push : champs inconnus ignorés');
select tests.push(jsonb_build_array(jsonb_build_object('entity','kart','id','aaaa0002-0000-4000-8000-0000000000f2',
  'updated_at', 100, 'payload', jsonb_build_object('name', repeat('x', 600000)))));
select is(tests.st(0) || '/' || tests.er(0), 'rejected/too_large', 'élément de plus de 512 Ko : too_large');

-- session v2 : ne touche pas aux champs legacy ; v1 ne touche pas aux champs v2
select public.sync_upsert('session', 'aaaa0003-0000-4000-8000-0000000000a1',
  '{"startedAt":5,"summary":{},"fixesGz":"H4sI-v1","laps":[]}', 10);
select tests.push($j$[{"entity":"session","id":"aaaa0003-0000-4000-8000-0000000000a1","updated_at":20,
  "payload":{"startedAt":5,"summary":{"name":"v2"},"laps":[],"deviceId":"aaaa0004-0000-4000-8000-000000000001",
             "gps":{"rateHz":25,"quality":"good","hAccMedianM":1.5},"fixesGz":"PIRATE"}}]$j$);
select is((select row(fixes_gz, device_id, gps_rate_hz, gps_quality, gps_hacc_median_m)::text from public.sessions
           where id = 'aaaa0003-0000-4000-8000-0000000000a1'),
          '(H4sI-v1,aaaa0004-0000-4000-8000-000000000001,25,good,1.5)',
          'session v2 : champs GPS écrits, points v1 intacts, fixesGz du payload ignoré');
select public.sync_upsert('session', 'aaaa0003-0000-4000-8000-0000000000a1',
  '{"startedAt":5,"summary":{"name":"v1 plus récent"},"laps":[]}', 30);
select is((select row(name, device_id, gps_quality)::text from public.sessions
           where id = 'aaaa0003-0000-4000-8000-0000000000a1'),
          '("v1 plus récent",aaaa0004-0000-4000-8000-000000000001,good)',
          'une édition v1 garde les champs GPS et boîtier de la v2');
select throws_ok($$select public.sync_upsert('device', 'x', '{}', 1)$$, '22023', null,
  'sync_upsert v1 : entité « device » inconnue');

-- tombe de session
select tests.push($j$[{"entity":"session","id":"aaaa0003-0000-4000-8000-000000000001","updated_at":300,"deleted_at":300}]$j$);
select is(tests.st(0), 'applied', 'tombe de session appliquée');
select is((select row(summary, track_id, best_lap_ms, deleted_at)::text from public.sessions
           where id = 'aaaa0003-0000-4000-8000-000000000001'), '({},,,300)', 'tombe : résumé et projections effacés');
select is((select count(*)::int from public.laps where session_id = 'aaaa0003-0000-4000-8000-000000000001'), 0,
          'tombe : tours supprimés');
select is((select count(*)::int from public.setups where session_id = 'aaaa0003-0000-4000-8000-000000000001'), 0,
          'tombe : réglage legacy supprimé');

-- quota dans un lot
reset role;
insert into public.karts (user_id, id, data, updated_at)
  select '00000000-0000-4000-8000-00000000000b', 'bbbb0002-0000-4000-8000-' || lpad(g::text, 12, '0'), '{}', 1
  from generate_series(1, 100) g;
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select tests.push($j$[
  {"entity":"kart","id":"bbbb0002-0000-4000-8000-000000009999","updated_at":5,"payload":{}},
  {"entity":"track","id":"bbbb0001-0000-4000-8000-000000000001","updated_at":5,"payload":{"name":"ok"}}
]$j$);
select is(tests.st(0) || '/' || tests.er(0), 'rejected/quota_exceeded', 'quota de karts atteint : quota_exceeded');
select is(tests.st(1), 'applied', 'quota : le reste du lot passe');

-- ================================================================== attach_trace
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select tests.push($j$[{"entity":"session","id":"aaaa0003-0000-4000-8000-000000000002","updated_at":100,
  "payload":{"startedAt":1700000000000,"summary":{"name":"avec trace"},"laps":[]}}]$j$);

reset role;
insert into storage.buckets (id, name) values ('traces', 'traces') on conflict (id) do nothing;
insert into storage.objects (bucket_id, name, metadata) values
  ('traces', '00000000-0000-4000-8000-00000000000a/aaaa0003-0000-4000-8000-000000000002.ckt', '{"size": 1234}'),
  ('traces', '00000000-0000-4000-8000-00000000000a/aaaa0003-0000-4000-8000-000000000009.ckt', '{"size": 99}');
select tests.as_user('00000000-0000-4000-8000-00000000000a');

select throws_ok($$select public.attach_trace('aaaa0003-0000-4000-8000-0000000000ff', repeat('a', 64), 1234, 100)$$,
  'P0001', 'not_found', 'attach_trace : session inconnue');
select throws_ok($$select public.attach_trace('aaaa0003-0000-4000-8000-000000000002', repeat('a', 64), 999, 100)$$,
  'P0001', 'size_mismatch', 'attach_trace : taille différente de l''objet');
select throws_ok($$select public.attach_trace('aaaa0003-0000-4000-8000-000000000002', 'xyz', 1234, 100)$$,
  'P0001', 'invalid', 'attach_trace : empreinte invalide');
select throws_ok($$select public.attach_trace('aaaa0003-0000-4000-8000-000000000002', repeat('a', 64), 1234, 100, 0, 'zip')$$,
  'P0001', 'invalid', 'attach_trace : format inconnu');
select throws_ok($$select public.attach_trace('aaaa0003-0000-4000-8000-000000000002', repeat('a', 64), 9999999, 100)$$,
  'P0001', 'invalid', 'attach_trace : plus de 5 Mo');

-- nominal
select is((select updated_at from public.sessions where id = 'aaaa0003-0000-4000-8000-000000000002'), 100::bigint,
          'avant : version LWW de la session');
select ok(public.attach_trace('aaaa0003-0000-4000-8000-000000000002', repeat('a', 64), 1234, 100, 20) is not null,
          'attach_trace : renvoie le curseur serveur');
select is((select row(trace_path, trace_format, trace_bytes, trace_fix_count, trace_imu_count)::text
           from public.sessions where id = 'aaaa0003-0000-4000-8000-000000000002'),
          '(00000000-0000-4000-8000-00000000000a/aaaa0003-0000-4000-8000-000000000002.ckt,ckt1,1234,100,20)',
          'attach_trace : colonnes trace_* écrites');
select is((select updated_at from public.sessions where id = 'aaaa0003-0000-4000-8000-000000000002'), 100::bigint,
          'attach_trace : la version LWW du client ne change pas');
-- une session rejouée en v2 ne perd pas sa trace
select tests.push($j$[{"entity":"session","id":"aaaa0003-0000-4000-8000-000000000002","updated_at":150,
  "payload":{"startedAt":1700000000000,"summary":{"name":"renommée"},"laps":[]}}]$j$);
select is((select row(name, trace_bytes)::text from public.sessions where id = 'aaaa0003-0000-4000-8000-000000000002'),
          '(renommée,1234)', 'sync_push v2 ne touche jamais à la trace');

-- B ne rattache pas à la session de A
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select throws_ok($$select public.attach_trace('aaaa0003-0000-4000-8000-000000000002', repeat('b', 64), 1234, 1)$$,
  'P0001', 'not_found', 'attach_trace : pas pour la session d''un autre');

-- tombe : le fichier de trace part en file de suppression
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select tests.push($j$[{"entity":"session","id":"aaaa0003-0000-4000-8000-000000000002","updated_at":400,"deleted_at":400}]$j$);
reset role;
select is((select row(bucket, path, reason)::text from private.storage_deletions),
          '(traces,00000000-0000-4000-8000-00000000000a/aaaa0003-0000-4000-8000-000000000002.ckt,session_deleted)',
          'tombe : le fichier de trace est mis en file de suppression');
select is((select trace_path from public.sessions where id = 'aaaa0003-0000-4000-8000-000000000002'), null,
          'tombe : la référence de trace est effacée');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok($$delete from storage.objects where bucket_id = 'traces'$$, '42501', null,
  'jamais de suppression de fichier en SQL');

-- ================================================================== sync_pull
reset role;
select tests.age();
select tests.as_user('00000000-0000-4000-8000-00000000000a');

select is((select array_agg(e ->> 'entity' order by ord)
           from jsonb_array_elements(public.sync_pull('{}') -> 'changes') with ordinality x(e, ord)),
          array['profile', 'device', 'device', 'track', 'kart', 'kart', 'kart', 'kart', 'setup_preset',
                'session', 'session', 'session'],
          'sync_pull : entités dans l''ordre profile, device, track, kart, setup_preset, session');
select is(public.sync_pull('{}') ->> 'has_more', 'false', 'sync_pull : tout tient dans une page');
select is(public.sync_pull('{}') ->> 'reset_required', 'false', 'sync_pull : pas de remise à zéro');

select is((select e -> 'data' ->> 'name' from jsonb_array_elements(public.sync_pull('{}') -> 'changes') e
           where e ->> 'entity' = 'track'), 'récent', 'sync_pull : circuit au format Track');
select is((select e -> 'data' -> 'laps' from jsonb_array_elements(public.sync_pull('{}') -> 'changes') e
           where e ->> 'id' = 'aaaa0003-0000-4000-8000-0000000000a1'), '[]'::jsonb,
          'sync_pull : une session embarque ses tours');
select is((select jsonb_array_length(e -> 'data' -> 'laps') from jsonb_array_elements(public.sync_pull('{}') -> 'changes') e
           where e ->> 'id' = 'aaaa0003-0000-4000-8000-000000000001'), 0, 'sync_pull : la tombe n''a plus de tours');
select is((select e ->> 'deleted_at' from jsonb_array_elements(public.sync_pull('{}') -> 'changes') e
           where e ->> 'id' = 'aaaa0003-0000-4000-8000-000000000001'), '300', 'sync_pull : les tombes sont transmises');
select is((select e -> 'data' -> 'gps' ->> 'quality' from jsonb_array_elements(public.sync_pull('{}') -> 'changes') e
           where e ->> 'id' = 'aaaa0003-0000-4000-8000-0000000000a1'), 'good', 'sync_pull : GPS de la session');
select is((select e -> 'data' ->> 'firstName' from jsonb_array_elements(public.sync_pull('{}') -> 'changes') e
           where e ->> 'entity' = 'profile'), 'Alice', 'sync_pull : profil');

-- curseurs : la page suivante est vide
select set_config('tests.cur', (public.sync_pull('{}') -> 'cursors')::text, true);
select is(jsonb_array_length(public.sync_pull(current_setting('tests.cur')::jsonb) -> 'changes'), 0,
          'sync_pull : avec les curseurs reçus, plus rien à lire');
select is(public.sync_pull(current_setting('tests.cur')::jsonb) -> 'cursors', current_setting('tests.cur')::jsonb,
          'sync_pull : les curseurs sont renvoyés tels quels quand rien ne change');

-- fenêtre de stabilité : une ligne écrite à l'instant n'est pas encore servie
select tests.push($j$[{"entity":"kart","id":"aaaa0002-0000-4000-8000-0000000000e1","updated_at":500,"payload":{"name":"neuf"}}]$j$);
select is(jsonb_array_length(public.sync_pull(current_setting('tests.cur')::jsonb) -> 'changes'), 0,
          'sync_pull : fenêtre de 10 s, une écriture toute fraîche n''est pas servie');
reset role;
select tests.age();
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is((select array_agg(e ->> 'id') from jsonb_array_elements(
             public.sync_pull(current_setting('tests.cur')::jsonb) -> 'changes') e),
          array['aaaa0002-0000-4000-8000-0000000000e1'], 'sync_pull : puis elle l''est, et elle seule');

-- pagination sans trou ni doublon
select is((tests.pull_all(1) ->> 'calls')::int, 13, 'pagination par 1 : une page par ligne');
select is((select count(distinct v)::int from jsonb_array_elements_text(tests.pull_all(1) -> 'ids') v), 13,
          'pagination par 1 : 13 lignes distinctes');
select is((select count(distinct v)::int from jsonb_array_elements_text(tests.pull_all(4) -> 'ids') v), 13,
          'pagination par 4 : 13 lignes distinctes');
select is(tests.pull_all(1000) -> 'ids', tests.pull_all(1) -> 'ids', 'pagination : même ordre quelle que soit la taille de page');

-- remise à zéro
select is(public.sync_pull('{"track":{"at":"2020-01-01T00:00:00+00:00","id":""}}') ->> 'reset_required', 'true',
          'sync_pull : curseur de plus de 30 jours → reset_required');
select is(jsonb_array_length(public.sync_pull('{"track":{"at":"2020-01-01T00:00:00+00:00","id":""}}') -> 'changes'), 0,
          'sync_pull : reset_required ne renvoie aucune ligne');
select throws_ok($$select public.sync_pull('{"track":{"at":"pas une date"}}')$$, 'P0001', 'invalid',
  'sync_pull : curseur illisible');
select throws_ok($$select public.sync_pull('[]')$$, 'P0001', 'invalid', 'sync_pull : curseurs non objet');

-- B ne lit que ses lignes
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is((select count(*)::int from jsonb_array_elements(public.sync_pull('{}', 1000) -> 'changes') e
           where e ->> 'id' like 'aaaa%'), 0, 'sync_pull : jamais de ligne d''un autre utilisateur');

-- anon et sans identité
select tests.as_anon();
select throws_ok($$select public.sync_push('[]')$$, '42501', null, 'anon : sync_push refusé');
select throws_ok($$select public.sync_pull('{}')$$, '42501', null, 'anon : sync_pull refusé');
select throws_ok($$select public.attach_trace('x', repeat('a', 64), 1, 1)$$, '42501', null, 'anon : attach_trace refusé');
select tests.as_user(null);
select throws_ok($$select public.sync_push('[]')$$, '28000', null, 'sans identité : sync_push refusé');
select throws_ok($$select public.sync_pull('{}')$$, '28000', null, 'sans identité : sync_pull refusé');

-- ================================================================== suppression de compte
reset role;
insert into storage.buckets (id, name) values ('avatars', 'avatars') on conflict (id) do nothing;
insert into storage.objects (bucket_id, name, metadata) values
  ('avatars', '00000000-0000-4000-8000-00000000000c/11111111-1111-4111-8111-111111111111.webp', '{"size": 10}'),
  ('traces', '00000000-0000-4000-8000-00000000000c/cccc0003-0000-4000-8000-000000000001.ckt', '{"size": 20}');
delete from private.storage_deletions;
select tests.as_user('00000000-0000-4000-8000-00000000000c');
select public.delete_my_account();
reset role;
select is((select array_agg(path order by path) from private.storage_deletions),
          array['00000000-0000-4000-8000-00000000000c/11111111-1111-4111-8111-111111111111.webp',
                '00000000-0000-4000-8000-00000000000c/cccc0003-0000-4000-8000-000000000001.ckt'],
          'delete_my_account : fichiers de l''appelant mis en file, ceux des autres non');
select is((select count(*)::int from auth.users where id = '00000000-0000-4000-8000-00000000000c'), 0,
          'delete_my_account : utilisateur supprimé');

select * from finish();
rollback;
