-- Storage (api) — correctifs de l'audit de sécurité (docs/backend/SECURITY.md) :
--   S4  remplacer une trace respecte le quota de 100 Mo (taille nette, hors fichier remplacé) ;
--   S5  nombre d'avatars borné (3 par utilisateur) dans un bucket public ;
--   S15 noms de fichiers stricts : vrais UUID, pas de nom commençant par « . ».

-- ------------------------------------------------------------------ S4 : quota net
-- Somme des AUTRES traces de l'appelant < 100 Mo (le fichier remplacé ne compte pas : on peut
-- toujours remplacer une trace pour la réduire). Dépassement maximal : un fichier (5 Mo), car
-- Storage ne connaît pas la taille du nouveau contenu au moment du contrôle.
create function private.trace_quota_ok(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0) < 104857600
  from storage.objects o
  where o.bucket_id = 'traces'
    and (storage.foldername(o.name))[1] = (select auth.uid())::text
    and o.name <> object_name
$$;

-- ------------------------------------------------------------------ S5 : avatars bornés
-- 3 emplacements : un nouvel avatar peut être envoyé pendant que l'ancien attend sa suppression
-- (`set_avatar` le met en file, `storage-gc` le supprime ensuite).
create function private.avatar_slots_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) < 3
  from storage.objects o
  where o.bucket_id = 'avatars'
    and (storage.foldername(o.name))[1] = (select auth.uid())::text
$$;

revoke all on function private.trace_quota_ok(text), private.avatar_slots_ok() from public, anon;
grant execute on function private.trace_quota_ok(text), private.avatar_slots_ok()
  to authenticated, service_role;

-- ------------------------------------------------------------------ politiques retendues
drop policy "traces: insert own" on storage.objects;
drop policy "traces: update own" on storage.objects;
drop policy "avatars: insert own" on storage.objects;
drop policy "avatars: update own" on storage.objects;

create policy "traces: insert own" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'traces'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.ckt$'
    and private.session_accepts_trace(name)
    and private.trace_quota_ok(name)
  );

create policy "traces: update own" on storage.objects for update to authenticated
  using (bucket_id = 'traces' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'traces'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.ckt$'
    and private.session_accepts_trace(name)
    and private.trace_quota_ok(name)
  );

create policy "avatars: insert own" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$'
    and private.avatar_slots_ok()
  );

create policy "avatars: update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$'
  );

-- ------------------------------------------------------------------ S15 : orphelins, regex stricte
create or replace function public.gc_enqueue_orphans()
returns int language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into private.storage_deletions (bucket, path, reason)
  select o.bucket_id, o.name, 'orphan'
  from storage.objects o
  where o.bucket_id in ('traces', 'avatars')
    and o.created_at < now() - interval '24 hours'
    and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-][A-Za-z0-9._-]{0,119}$'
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
