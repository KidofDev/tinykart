-- Storage (api) : buckets `traces` et `avatars`, politiques, quotas, et fonctions réservées au
-- serveur (Edge Functions avec la clé secrète). Voir docs/backend/DATA_MODEL.md §4.
--
-- Règle d'or : on ne supprime JAMAIS un fichier par `delete from storage.objects` (Supabase le
-- refuse) : les suppressions passent par la file `private.storage_deletions`, traitée par la
-- fonction Edge `storage-gc` via l'API Storage.

-- ------------------------------------------------------------------ buckets
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('traces', 'traces', false, 5242880, array['application/octet-stream']),
  ('avatars', 'avatars', true, 524288, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ------------------------------------------------------------------ fonctions des politiques
-- `traces/<uid>/<session>.ckt` : la session doit exister, être à l'appelant et ne pas être
-- supprimée (le client crée la session par sync_push avant d'envoyer la trace).
create function private.session_accepts_trace(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.sessions s
    where s.user_id = (select auth.uid())
      and s.deleted_at is null
      and s.id = regexp_replace(storage.filename(object_name), '\.ckt$', '')
      and (storage.foldername(object_name))[1] = (select auth.uid())::text
  )
$$;

-- Somme des traces de l'appelant < 100 Mo. Storage ne connaît pas la taille d'un fichier au moment
-- du contrôle d'insertion : le dépassement maximal est donc d'un fichier (≤ 5 Mo).
create function private.trace_quota_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0) < 104857600
  from storage.objects o
  where o.bucket_id = 'traces'
    and (storage.foldername(o.name))[1] = (select auth.uid())::text
$$;

revoke all on function private.session_accepts_trace(text), private.trace_quota_ok()
  from public, anon;
grant execute on function private.session_accepts_trace(text), private.trace_quota_ok()
  to authenticated, service_role;

-- ------------------------------------------------------------------ politiques `traces`
create policy "traces: select own" on storage.objects for select to authenticated
  using (bucket_id = 'traces' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "traces: insert own" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'traces'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.ckt$'
    and private.session_accepts_trace(name)
    and private.trace_quota_ok()
  );

-- `upsert` (remplacer une trace) exige select + insert + update.
create policy "traces: update own" on storage.objects for update to authenticated
  using (bucket_id = 'traces' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'traces'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.ckt$'
    and private.session_accepts_trace(name)
  );

create policy "traces: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'traces' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ------------------------------------------------------------------ politiques `avatars`
-- Lecture publique par URL (bucket public) : pas de politique de lecture large ; la liste des
-- fichiers n'est visible que dans son propre dossier. Nom aléatoire ⇒ URL non devinable.
create policy "avatars: select own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars: insert own" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png)$'
  );

create policy "avatars: update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png)$'
  );

create policy "avatars: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ------------------------------------------------------------------ RPC réservées au serveur
-- Le schéma `private` n'est pas exposé à PostgREST : les Edge Functions (clé secrète = rôle
-- `service_role`) passent par ces enveloppes `public`, jamais accordées à anon/authenticated.

-- Limite de débit par utilisateur et par action (fenêtre fixe), pour les Edge Functions.
-- Renvoie `false` au-delà de `p_max` (le compteur est conservé : les abus restent comptés).
create function public.api_hit_rate_limit(
  p_user_id uuid, p_action text, p_max int, p_window_seconds int
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if p_user_id is null or p_action is null or char_length(p_action) not between 1 and 64
     or p_max not between 1 and 100000 or p_window_seconds not between 1 and 604800 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  insert into private.rate_limits as r (user_id, action, window_start, hits)
    values (
      p_user_id, p_action,
      date_bin(make_interval(secs => p_window_seconds), now(), timestamptz '2000-01-01 00:00:00+00'),
      1)
    on conflict (user_id, action, window_start) do update set hits = r.hits + 1
    returning r.hits into n;
  return n <= p_max;
end $$;

-- File de suppressions : réserve un lot (verrou `skip locked`, une tentative de plus) …
create function public.gc_claim_deletions(p_limit int default 200)
returns table (id bigint, bucket text, path text)
language sql security definer set search_path = '' as $$
  with picked as (
    select d.id
    from private.storage_deletions d
    where d.attempts < 10
    order by d.created_at, d.id
    limit least(greatest(coalesce(p_limit, 200), 1), 500)
    for update skip locked
  )
  update private.storage_deletions d
     set attempts = d.attempts + 1
    from picked
   where d.id = picked.id
  returning d.id, d.bucket, d.path
$$;

-- … puis acquitte : les réussites sortent de la file, les échecs gardent leur erreur (nouvel essai
-- au prochain passage ; après 10 tentatives la ligne reste, visible pour `ops`).
create function public.gc_ack_deletions(p_ok bigint[], p_failed jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from private.storage_deletions d where d.id = any (coalesce(p_ok, '{}'));
  update private.storage_deletions d
     set last_error = left(f.error, 300)
    from jsonb_to_recordset(coalesce(p_failed, '[]'::jsonb)) as f (id bigint, error text)
   where d.id = f.id;
end $$;

-- Orphelins : objets de plus de 24 h sans session vivante (traces) ou différents de l'avatar
-- courant (avatars). Ils sont mis en file (jamais supprimés ici) ; 1 000 par passage.
create function public.gc_enqueue_orphans()
returns int language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into private.storage_deletions (bucket, path, reason)
  select o.bucket_id, o.name, 'orphan'
  from storage.objects o
  where o.bucket_id in ('traces', 'avatars')
    and o.created_at < now() - interval '24 hours'
    and o.name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'
    and not exists (
      select 1 from public.sessions s
      where o.bucket_id = 'traces' and s.trace_path = o.name and s.deleted_at is null)
    and not exists (
      select 1 from public.profiles p
      where o.bucket_id = 'avatars' and p.avatar_path = o.name)
  limit 1000
  on conflict (bucket, path) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function
  public.api_hit_rate_limit(uuid, text, int, int),
  public.gc_claim_deletions(int),
  public.gc_ack_deletions(bigint[], jsonb),
  public.gc_enqueue_orphans()
  from public, anon, authenticated;
grant execute on function
  public.api_hit_rate_limit(uuid, text, int, int),
  public.gc_claim_deletions(int),
  public.gc_ack_deletions(bigint[], jsonb),
  public.gc_enqueue_orphans()
  to service_role;
