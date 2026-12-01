-- Chrono Karting — backend v2, migration 6 : pseudo, profil public, avatar, amis
-- (docs/backend/DATA_MODEL.md §2.1, §2.11, §3.4, §3.6).
--
-- Vie privée : par défaut un profil est PRIVÉ et sans pseudo. Aucune politique de lecture croisée sur
-- `profiles` : les autres ne voient jamais prénom, niveau, catégorie. Les lectures croisées passent par
-- des fonctions security definer qui ne renvoient que pseudo (+ avatar).
-- Erreurs métier : exception P0001 dont le message est le code.

-- ------------------------------------------------------------------ profils : pseudo, visibilité, avatar
-- recherche par préfixe sans casse (index text_pattern_ops : LIKE 'abc%' utilise l'index)
create index profiles_username_prefix on public.profiles (lower(username) text_pattern_ops)
  where username is not null;

-- Pseudo : 3 à 20 caractères [A-Za-z0-9_.-], unique sans casse, hors noms réservés ; 10 changements / jour.
-- Erreurs : invalid_username, username_taken, rate_limited.
create function public.set_username(p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_username is null or p_username !~ '^[A-Za-z0-9_.-]{3,20}$'
     or lower(p_username) in ('admin', 'support', 'moderator', 'chrono', 'kartbox', 'system') then
    raise exception 'invalid_username' using errcode = 'P0001';
  end if;
  -- déjà mon pseudo (à la casse près) : on peut seulement en changer la casse
  perform private.hit_rate_limit('set_username', 10, interval '1 day');
  begin
    update public.profiles set username = p_username where id = uid;
  exception when unique_violation then
    raise exception 'username_taken' using errcode = 'P0001';
  end;
  return p_username;
end $$;

-- Profil public : visible dans les classements « tous » sous son pseudo. Exige un pseudo.
-- Erreur : username_required.
create function public.set_profile_visibility(p_public boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_public is null then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  if p_public and not exists (select 1 from public.profiles where id = uid and username is not null) then
    raise exception 'username_required' using errcode = 'P0001';
  end if;
  update public.profiles set is_public = p_public where id = uid;
  return p_public;
end $$;

-- Avatar : NULL = retirer ; sinon chemin `<uid>/<uuid>.(webp|jpg|png)` d'un objet existant du bucket
-- `avatars`. L'ancien fichier part en file de suppression. Erreurs : invalid, not_found.
create function public.set_avatar(p_path text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  old_path text;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_path is not null then
    if p_path !~ ('^' || uid::text || '/[0-9a-f-]{36}\.(webp|jpg|png)$') then
      raise exception 'invalid' using errcode = 'P0001';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'avatars' and o.name = p_path) then
      raise exception 'not_found' using errcode = 'P0001';
    end if;
  end if;
  select avatar_path into old_path from public.profiles where id = uid;
  update public.profiles set avatar_path = p_path where id = uid;
  if old_path is not null and old_path is distinct from p_path then
    insert into private.storage_deletions (bucket, path, reason)
      values ('avatars', old_path, 'avatar_replaced')
      on conflict (bucket, path) do nothing;
  end if;
  return p_path;
end $$;

-- ------------------------------------------------------------------ amis
-- Une ligne par paire (user_low < user_high). Écriture par RPC seulement. Le bloqué ne voit pas
-- le blocage (la ligne lui est invisible).
create table public.friendships (
  user_low uuid not null references auth.users (id) on delete cascade,
  user_high uuid not null references auth.users (id) on delete cascade,
  requested_by uuid not null,
  status text not null check (status in ('pending', 'accepted', 'blocked')),
  blocked_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_low, user_high),
  check (user_low < user_high),
  check (requested_by in (user_low, user_high)),
  check (blocked_by is null or blocked_by in (user_low, user_high)),
  check ((status = 'blocked') = (blocked_by is not null))
);
create index friendships_high on public.friendships (user_high);

create trigger friendships_updated before update on public.friendships
  for each row execute function private.set_updated_at();

alter table public.friendships enable row level security;
create policy "friendships: select own" on public.friendships for select to authenticated
  using ((select auth.uid()) in (user_low, user_high)
         and (status <> 'blocked' or blocked_by = (select auth.uid())));

revoke all on public.friendships from anon, authenticated;
grant select on public.friendships to authenticated;

-- Demander en ami (par pseudo exact d'un profil PUBLIC). Si l'autre m'avait déjà demandé : accepté.
-- Retour : 'pending' | 'accepted'. Erreurs : username_required (je n'ai pas de pseudo), not_found
-- (inconnu, privé, ou blocage dans un sens ou l'autre : rien n'est révélé), self, already_friends,
-- rate_limited (20 par jour).
create function public.request_friend(p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  target uuid;
  lo uuid;
  hi uuid;
  f public.friendships%rowtype;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = uid and username is not null) then
    raise exception 'username_required' using errcode = 'P0001';
  end if;
  perform private.hit_rate_limit('request_friend', 20, interval '1 day');
  select id into target from public.profiles
    where lower(username) = lower(coalesce(p_username, '')) and is_public;
  if target is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if target = uid then
    raise exception 'self' using errcode = 'P0001';
  end if;
  lo := least(uid, target);
  hi := greatest(uid, target);
  select * into f from public.friendships where user_low = lo and user_high = hi;
  if found then
    if f.status = 'blocked' then
      raise exception 'not_found' using errcode = 'P0001';
    elsif f.status = 'accepted' then
      raise exception 'already_friends' using errcode = 'P0001';
    elsif f.requested_by = uid then
      return 'pending';
    end if;
    update public.friendships set status = 'accepted' where user_low = lo and user_high = hi;
    return 'accepted';
  end if;
  insert into public.friendships (user_low, user_high, requested_by, status)
    values (lo, hi, uid, 'pending');
  return 'pending';
end $$;

-- Répondre à une demande reçue de `p_user` : accepter, ou refuser (la ligne est supprimée).
-- Erreur : not_found.
create function public.respond_friend_request(p_user uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n int;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_accept then
    update public.friendships set status = 'accepted'
      where user_low = least(uid, p_user) and user_high = greatest(uid, p_user)
        and status = 'pending' and requested_by = p_user;
  else
    delete from public.friendships
      where user_low = least(uid, p_user) and user_high = greatest(uid, p_user)
        and status = 'pending' and requested_by = p_user;
  end if;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
end $$;

-- Retirer un ami, ou annuler ma demande en attente. Sans effet si l'autre m'a bloqué.
create function public.remove_friend(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  delete from public.friendships
    where user_low = least(uid, p_user) and user_high = greatest(uid, p_user)
      and status in ('accepted', 'pending');
end $$;

-- Bloquer : remplace toute relation. (La migration `v2_stand` redéfinit cette fonction pour retirer
-- aussi les deux personnes des sessions en direct de l'autre.)
create function public.block_user(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_user is null or p_user = uid or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  insert into public.friendships (user_low, user_high, requested_by, status, blocked_by)
    values (least(uid, p_user), greatest(uid, p_user), uid, 'blocked', uid)
    on conflict (user_low, user_high) do update
      set status = 'blocked', blocked_by = uid;
end $$;

-- Débloquer (seulement mes propres blocages) : la ligne est supprimée.
create function public.unblock_user(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  delete from public.friendships
    where user_low = least(uid, p_user) and user_high = greatest(uid, p_user)
      and status = 'blocked' and blocked_by = uid;
end $$;

-- Mes amis, demandes et blocages. `direction` : incoming | outgoing | mutual (ami accepté) ; un blocage
-- que j'ai posé est « outgoing ». Je ne vois jamais un blocage posé par l'autre.
create function public.list_friends()
returns table (user_id uuid, username text, avatar_path text, status text, direction text, since timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  return query
  select o.id, p.username, p.avatar_path, f.status,
         case when f.status = 'accepted' then 'mutual'
              when f.requested_by = uid then 'outgoing'
              else 'incoming' end,
         f.updated_at
  from public.friendships f
  cross join lateral (select case when f.user_low = uid then f.user_high else f.user_low end as id) o
  join public.profiles p on p.id = o.id
  where uid in (f.user_low, f.user_high)
    and (f.status <> 'blocked' or f.blocked_by = uid)
  order by f.status, lower(p.username);
end $$;

-- Recherche de profils publics par préfixe de pseudo (≥ 3 caractères). Ni moi, ni les bloqués.
-- Erreurs : invalid, rate_limited (60 par minute).
create function public.search_public_profiles(p_prefix text, p_limit int default 20)
returns table (username text, avatar_path text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  pat text;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_prefix is null or char_length(btrim(p_prefix)) < 3 or char_length(p_prefix) > 20 then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  perform private.hit_rate_limit('search_profiles', 60, interval '1 minute');
  pat := replace(replace(replace(lower(btrim(p_prefix)), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  select p.username, p.avatar_path
  from public.profiles p
  where p.is_public and p.username is not null and p.id <> uid
    and lower(p.username) like pat
    and not exists (
      select 1 from public.friendships f
      where f.status = 'blocked'
        and f.user_low = least(uid, p.id) and f.user_high = greatest(uid, p.id))
  order by lower(p.username)
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;

-- ------------------------------------------------------------------ droits
revoke all on function
  public.set_username(text), public.set_profile_visibility(boolean), public.set_avatar(text),
  public.request_friend(text), public.respond_friend_request(uuid, boolean), public.remove_friend(uuid),
  public.block_user(uuid), public.unblock_user(uuid), public.list_friends(),
  public.search_public_profiles(text, int)
  from public, anon;
grant execute on function
  public.set_username(text), public.set_profile_visibility(boolean), public.set_avatar(text),
  public.request_friend(text), public.respond_friend_request(uuid, boolean), public.remove_friend(uuid),
  public.block_user(uuid), public.unblock_user(uuid), public.list_friends(),
  public.search_public_profiles(text, int)
  to authenticated;
