-- Chrono Karting — backend v2, migration 3/4 : catalogue de circuits publics
-- (docs/backend/DATA_MODEL.md §2.5, §3.3).
--
-- `tracks` = circuits personnels synchronisés (privés). `public_tracks` = catalogue partagé, créé par
-- `publish_track`, FIGÉ pour son créateur (il ne peut plus déplacer la ligne sous un classement).
-- Lecture réservée aux utilisateurs connectés ; aucune écriture directe.

create table public.public_tracks (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  country char(2) check (country ~ '^[A-Z]{2}$'),
  city text check (char_length(city) <= 80),
  start_line extensions.geography(LineString, 4326) not null,
  split_lines extensions.geography(MultiLineString, 4326),
  outline extensions.geography(LineString, 4326),
  anchor extensions.geography(Point, 4326) not null,
  direction smallint not null check (direction in (-1, 0, 1)),
  length_m real check (length_m between 150 and 5000),
  -- objet Track prêt à télécharger (id = cet uuid, source 'imported')
  track jsonb not null,
  status text not null default 'public' check (status in ('public', 'verified', 'hidden')),
  -- +1 à chaque modification des portes (admin) : les vérifications d'une autre version sortent du classement
  geometry_version int not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  source_track_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index public_tracks_anchor on public.public_tracks using gist (anchor);
create index public_tracks_outline on public.public_tracks using gist (outline);
create index public_tracks_start_line on public.public_tracks using gist (start_line);
create index public_tracks_status on public.public_tracks (status);
create index public_tracks_country_name on public.public_tracks (country, lower(name));
create index public_tracks_created_by on public.public_tracks (created_by);

create function private.public_tracks_before_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if extensions.st_asbinary(new.start_line) is distinct from extensions.st_asbinary(old.start_line)
     or extensions.st_asbinary(new.split_lines) is distinct from extensions.st_asbinary(old.split_lines) then
    new.geometry_version := old.geometry_version + 1;
  end if;
  return new;
end $$;
revoke all on function private.public_tracks_before_update() from public, anon, authenticated;

create trigger public_tracks_before_update before update on public.public_tracks
  for each row execute function private.public_tracks_before_update();

alter table public.public_tracks enable row level security;
create policy "public tracks: select" on public.public_tracks for select to authenticated
  using (status in ('public', 'verified'));

-- Aucune écriture pour les clients ; lecture par colonnes (jamais `created_by` ni `source_track_id`,
-- qui relieraient un circuit à son auteur). Le client nomme donc ses colonnes : `select=*` est refusé.
revoke all on public.public_tracks from anon, authenticated;
grant select (id, name, country, city, start_line, split_lines, outline, anchor, direction, length_m,
              track, status, geometry_version, created_at, updated_at)
  on public.public_tracks to authenticated;

-- ------------------------------------------------------------------ nearest_tracks
-- Circuits proches d'un point : les miens (`own`) et ceux du catalogue (`public`), les plus proches
-- d'abord. Distance = minimum des distances au repère et au tracé (même règle que
-- `timing-core.detectTrack`). Un circuit public déjà copié chez moi n'est renvoyé qu'une fois.
create function public.nearest_tracks(
  p_lat double precision, p_lon double precision, p_radius_m int default 3000
)
returns table (
  kind text, id text, public_track_id uuid, name text, country text, city text,
  status text, distance_m double precision
)
language plpgsql stable security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  p extensions.geography;
begin
  if p_lat is null or p_lon is null or p_radius_m is null
     or p_lat not between -90 and 90 or p_lon not between -180 and 180
     or p_radius_m not between 1 and 50000 then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  p := extensions.st_setsrid(extensions.st_makepoint(p_lon, p_lat), 4326)::extensions.geography;
  return query
  select x.kind, x.id, x.public_track_id, x.name, x.country, x.city, x.status, x.d
  from (
    select 'own'::text as kind, t.id, t.public_track_id, t.name, t.country::text as country, t.city,
           null::text as status,
           least(extensions.st_distance(t.anchor, p), extensions.st_distance(t.outline, p)) as d
    from public.tracks t
    where t.deleted_at is null
      and (extensions.st_dwithin(t.anchor, p, p_radius_m) or extensions.st_dwithin(t.outline, p, p_radius_m))
    union all
    select 'public'::text, pt.id::text, pt.id, pt.name, pt.country::text, pt.city, pt.status,
           least(extensions.st_distance(pt.anchor, p), extensions.st_distance(pt.outline, p))
    from public.public_tracks pt
    where (extensions.st_dwithin(pt.anchor, p, p_radius_m) or extensions.st_dwithin(pt.outline, p, p_radius_m))
      and not exists (
        select 1 from public.tracks t2 where t2.deleted_at is null and t2.public_track_id = pt.id)
  ) x
  order by x.d, x.name
  limit 20;
end $$;

revoke all on function public.nearest_tracks(double precision, double precision, int) from public, anon;
grant execute on function public.nearest_tracks(double precision, double precision, int) to authenticated;

-- ------------------------------------------------------------------ publish_track
-- Publie un de MES circuits dans le catalogue. Doublon (ligne d'arrivée à ≤ 30 m d'un circuit non
-- masqué) → renvoie l'existant. Ne modifie pas la ligne `tracks` : le client met `publicTrackId`
-- dans son `Track` et synchronise (le modèle dernier-modifié-gagne reste propre).
-- Erreurs : not_found, invalid, rate_limited (5 par jour).
create function public.publish_track(p_track_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  t public.tracks%rowtype;
  dup uuid;
  new_id uuid := gen_random_uuid();
  doc jsonb;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into t from public.tracks
    where user_id = uid and id = p_track_id and deleted_at is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if t.start_line is null or t.anchor is null or char_length(coalesce(t.name, '')) < 2
     or t.length_m is null or t.length_m not between 150 and 5000 then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  perform private.hit_rate_limit('publish_track', 5, interval '1 day');

  select pt.id into dup from public.public_tracks pt
    where pt.status <> 'hidden' and extensions.st_dwithin(pt.start_line, t.start_line, 30)
    order by extensions.st_distance(pt.start_line, t.start_line)
    limit 1;
  if dup is not null then
    return jsonb_build_object('public_track_id', dup, 'status', 'duplicate');
  end if;

  doc := jsonb_set(jsonb_set(jsonb_set(t.data, '{id}', to_jsonb(new_id::text)),
                             '{source}', '"imported"'),
                   '{publicTrackId}', to_jsonb(new_id::text));
  insert into public.public_tracks
      (id, name, country, city, start_line, split_lines, outline, anchor, direction, length_m,
       track, created_by, source_track_id)
    values (new_id, t.name, t.country, t.city, t.start_line, t.split_lines, t.outline, t.anchor,
            coalesce(t.direction, 0), t.length_m, doc, uid, t.id);
  return jsonb_build_object('public_track_id', new_id, 'status', 'created');
end $$;

revoke all on function public.publish_track(text) from public, anon;
grant execute on function public.publish_track(text) to authenticated;
