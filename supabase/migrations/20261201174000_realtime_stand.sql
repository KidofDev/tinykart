-- Realtime (api) : accès au canal privé `stand:<live_session_id>` (docs/backend/STAND.md).
-- Seuls le propriétaire et les invités d'une session ouverte et non expirée lisent et écrivent
-- (Broadcast et Presence). Ne PAS activer la RLS sur realtime.messages : elle l'est déjà.
-- Réglage projet à désactiver : Realtime → « Allow public access » (voir docs/BACKEND_SETUP.md).

create policy "stand: read" on realtime.messages for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select private.can_access_stand((select realtime.topic())))
  );

create policy "stand: send" on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select private.can_access_stand((select realtime.topic())))
  );
