-- Chrono Karting — backend v2, migration 1/4 : fondations (docs/backend/DATA_MODEL.md §1, §3.1, §2.13).
-- PostGIS, schéma `private`, utilitaires, limites de débit, file de suppression Storage.
-- Rien ici ne change le comportement de l'app publiée (v1), sauf `touch_server_updated_at`
-- qui passe à clock_timestamp() (ordre strict dans un lot).
--
-- pg_cron / pg_net : créés par la migration `*_cron_*` (api) qui est seule à les utiliser.

-- ------------------------------------------------------------------ extensions
create extension if not exists postgis with schema extensions;

-- ------------------------------------------------------------------ schéma privé
-- Non exposé par l'API (config.toml : api.schemas = ["public"]). `authenticated` y a l'usage
-- (nécessaire pour les fonctions appelées par les politiques RLS et les fonctions invoker) mais
-- aucun droit sur ses tables ; `execute` est accordé fonction par fonction.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ------------------------------------------------------------------ curseur de synchro
-- clock_timestamp() : deux lignes écrites dans la même transaction (un lot de sync_push) reçoivent
-- des curseurs distincts et ordonnés.
create or replace function public.touch_server_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.server_updated_at := clock_timestamp();
  return new;
end $$;
-- fonction de trigger : jamais appelée par un client
revoke all on function public.touch_server_updated_at() from public, anon, authenticated;

-- tables « serveur » (non synchronisées) : updated_at timestamptz posé par trigger
create function private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ------------------------------------------------------------------ conversions sûres
-- Une valeur illisible donne NULL, jamais une erreur : une ligne mal formée d'un client v1 ne
-- doit pas bloquer sa file de synchro. Aucune de ces fonctions n'utilise de bloc EXCEPTION
-- (pas de sous-transaction par appel) : la forme est vérifiée par expression régulière.
create function private.try_num(t text)
returns numeric language sql immutable parallel safe set search_path = '' as $$
  select case
    when t ~ '^-?[0-9]{1,30}(\.[0-9]{1,30})?([eE][-+]?[0-9]{1,2})?$' then t::numeric
  end
$$;

create function private.try_int(t text)
returns int language sql immutable parallel safe set search_path = '' as $$
  select case
    when private.try_num(t) between -2147483648 and 2147483647 then round(private.try_num(t))::int
  end
$$;

-- entier arrondi dans [lo, hi], sinon NULL
create function private.try_int_between(t text, lo int, hi int)
returns int language sql immutable parallel safe set search_path = '' as $$
  select case when private.try_int(t) between lo and hi then private.try_int(t) end
$$;

-- réel dans [lo, hi], sinon NULL
create function private.try_real_between(t text, lo numeric, hi numeric)
returns real language sql immutable parallel safe set search_path = '' as $$
  select case when private.try_num(t) between lo and hi then private.try_num(t)::real end
$$;

create function private.is_uuid_text(t text)
returns boolean language sql immutable parallel safe set search_path = '' as $$
  select coalesce(t ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', false)
$$;

create function private.try_uuid(t text)
returns uuid language sql immutable parallel safe set search_path = '' as $$
  select case
    when t ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t::uuid
  end
$$;

create function private.now_ms()
returns bigint language sql stable set search_path = '' as $$
  select (extract(epoch from now()) * 1000)::bigint
$$;

-- ------------------------------------------------------------------ géométries depuis le JSON de l'app
-- Une coordonnée est valide si lat ∈ [-90, 90] et lon ∈ [-180, 180] ; sinon la géométrie est NULL.
create function private.point_from_latlon(p jsonb)
returns extensions.geometry language sql immutable parallel safe set search_path = '' as $$
  select case
    when jsonb_typeof(p) = 'object'
     and private.try_num(p ->> 'lat') between -90 and 90
     and private.try_num(p ->> 'lon') between -180 and 180
    then extensions.st_setsrid(
           extensions.st_makepoint(private.try_num(p ->> 'lon')::float8, private.try_num(p ->> 'lat')::float8),
           4326)
  end
$$;

-- une porte {a:{lat,lon}, b:{lat,lon}} → segment
create function private.line_from_gate(g jsonb)
returns extensions.geography language sql immutable parallel safe set search_path = '' as $$
  select case
    when jsonb_typeof(g) = 'object'
     and private.point_from_latlon(g -> 'a') is not null
     and private.point_from_latlon(g -> 'b') is not null
    then extensions.st_makeline(private.point_from_latlon(g -> 'a'), private.point_from_latlon(g -> 'b'))
           ::extensions.geography
  end
$$;

-- les portes intermédiaires, dans l'ordre : MultiLineString (NULL si l'une est illisible)
create function private.multiline_from_gates(gates jsonb)
returns extensions.geography language sql immutable parallel safe set search_path = '' as $$
  select case
    when jsonb_typeof(gates) = 'array'
     and jsonb_array_length(gates) between 1 and 20
     and not exists (
       select 1 from jsonb_array_elements(gates) g where private.line_from_gate(g) is null)
    then (
      select extensions.st_multi(
               extensions.st_collect(private.line_from_gate(g.value)::extensions.geometry order by g.ord))
               ::extensions.geography
      from jsonb_array_elements(gates) with ordinality as g(value, ord))
  end
$$;

-- un tableau de {lat, lon} → LineString (2 à 5 000 points, tous lisibles)
create function private.line_from_points(pts jsonb)
returns extensions.geography language sql immutable parallel safe set search_path = '' as $$
  select case
    when jsonb_typeof(pts) = 'array'
     and jsonb_array_length(pts) between 2 and 5000
     and not exists (
       select 1 from jsonb_array_elements(pts) p where private.point_from_latlon(p) is null)
    then (
      select extensions.st_makeline(private.point_from_latlon(p.value) order by p.ord)::extensions.geography
      from jsonb_array_elements(pts) with ordinality as p(value, ord))
  end
$$;

-- ------------------------------------------------------------------ limites de débit
create table private.rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (user_id, action, window_start)
);
create index rate_limits_window on private.rate_limits (window_start);

-- Compte un appel de `auth.uid()` pour `p_action` dans la fenêtre fixe courante ; au-delà de
-- `p_max` : exception `rate_limited`. (L'exception annule la transaction, donc aussi l'incrément :
-- pour compter des ÉCHECS, la fonction appelante doit renvoyer une valeur au lieu de lever.)
create function private.hit_rate_limit(p_action text, p_max int, p_window interval)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n int;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  insert into private.rate_limits as r (user_id, action, window_start, hits)
    values (uid, p_action, date_bin(p_window, now(), timestamptz '2000-01-01 00:00:00+00'), 1)
    on conflict (user_id, action, window_start) do update set hits = r.hits + 1
    returning r.hits into n;
  if n > p_max then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
end $$;

-- ------------------------------------------------------------------ files et relevés internes
-- File des fichiers Storage à supprimer par l'API (jamais de `delete from storage.objects` en SQL).
create table private.storage_deletions (
  id bigserial primary key,
  bucket text not null,
  path text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  attempts int not null default 0,
  last_error text,
  unique (bucket, path)
);

-- Relevés d'usage (alertes de quota, `ops`).
create table private.usage_snapshots (
  taken_at timestamptz primary key default now(),
  db_bytes bigint,
  storage_bytes bigint,
  objects bigint,
  users bigint,
  sessions bigint
);

alter table private.rate_limits enable row level security;
alter table private.storage_deletions enable row level security;
alter table private.usage_snapshots enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;

-- ------------------------------------------------------------------ droits d'exécution
-- Rien n'est exécutable par défaut ; seules les fonctions appelées dans un contexte invoker (triggers,
-- politiques, fonctions publiques) sont accordées à `authenticated`.
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.try_num(text), private.try_int(text), private.try_int_between(text, int, int),
  private.try_real_between(text, numeric, numeric), private.is_uuid_text(text), private.try_uuid(text),
  private.now_ms(), private.point_from_latlon(jsonb), private.line_from_gate(jsonb),
  private.multiline_from_gates(jsonb), private.line_from_points(jsonb), private.hit_rate_limit(text, int, interval)
  to authenticated, service_role;
