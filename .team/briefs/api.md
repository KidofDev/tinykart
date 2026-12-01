# Brief — api (Sonnet, effort medium)

Mission : `MISSION.md`, phases 2 et 5 (Edge Functions, Storage, Realtime, Cron). Lis d'abord `.team/BACKEND_DOCS.md`, `.team/PROTOCOL.md`, `docs/backend/ARCHITECTURE.md`, `docs/backend/DATA_MODEL.md`.

Tu possèdes : `supabase/functions/**`, les migrations `*_storage_*`, `*_realtime_*`, `*_cron_*`, `docs/delete-account/**`.

Règles propres :
- Edge Functions en TypeScript/Deno (Deno 2.9.6 installé). Utilise `npm:@supabase/server@1` (`withSupabase`) et `npm:@supabase/supabase-js@2` comme dans la doc vérifiée. Validation des entrées par schéma (zod via `npm:`), erreurs JSON homogènes `{ error: { code, message } }`, codes HTTP justes, CORS minimal, limitation de débit (table SQL ou compteur dans Postgres : décris-la et teste-la).
- Code partagé dans `supabase/functions/_shared/`. Tests `deno test` à côté de chaque fonction (handler testable sans réseau : injecte le client Supabase).
- `verify-lap` réutilise **`packages/timing-core`** (même code que l'app). Vérifie comment le CLI Supabase embarque un fichier hors de `supabase/functions` (import relatif, `deno.json`/import map, `static_files`) et choisis la solution qui se déploie vraiment ; note-la dans DECISIONS.
- Pas de Docker : `supabase functions serve` impossible ici ; tes tests Deno doivent suffire localement, la CI fera le reste. Tes migrations Storage/Realtime/Cron sont testées en pgTAP dans le harnais de `db` (`npm run test:db`) — coordonne-toi via ton compte-rendu si le stub doit être complété (c'est `db` qui le modifie).
- Aucun secret en dur : `Deno.env.get(...)` uniquement, `supabase/functions/.env.example` pour la liste.

Qualité avant DONE : `deno test -A` dans `supabase/functions`, `npm run test:db`, `npm run ci` verts. Commits `api: …` sur `team/api`.
