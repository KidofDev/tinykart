# Faits vérifiés dans la doc officielle (règle 7) — 2026-12-01

Source : lecture des pages supabase.com/docs le 2026-12-01 (lead). À relire avant d'écrire du code Supabase ; en cas de doute, relire la page citée.

## Clés (guides/api/api-keys, guides/functions/secrets)
- App : clé **publishable** `sb_publishable_…` (`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), jamais la secrète. Les clés legacy `anon` / `service_role` (JWT) marchent encore, dépréciation annoncée début 2027 → l'app accepte les deux noms (`EXPO_PUBLIC_SUPABASE_ANON_KEY` en repli).
- Clé **secrète** `sb_secret_…` : uniquement Edge Functions et CI.
- Variables injectées dans les Edge Functions : `SUPABASE_URL`, `SUPABASE_DB_URL`, `SUPABASE_JWKS`, `SUPABASE_PUBLISHABLE_KEYS` et `SUPABASE_SECRET_KEYS` (dictionnaires JSON, clé `default`), legacy `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. Les noms de secrets perso ne peuvent pas commencer par `SUPABASE_`.
- Recommandé dans les fonctions : `npm:@supabase/server@1` → `withSupabase({ auth: 'user' | 'secret' | 'publishable' | 'none' }, handler)` (`ctx.userClaims`, `ctx.supabase` sous RLS, `ctx.supabaseAdmin`). `verify_jwt` vaut true par défaut (`[functions.<nom>] verify_jwt = false` dans config.toml pour une fonction publique).

## CLI (v3.4.0, installé en devDependency : `npx supabase …`)
- `supabase start` / `stop` — **exige Docker** (indisponible sur ce poste, voir plus bas).
- `supabase db reset`, `supabase migration up`, `supabase link <ref>` (`SUPABASE_DB_PASSWORD` en CI), `supabase db push [--dry-run]`.
- `supabase test db` → pgTAP, fichiers `supabase/tests/database/*.sql` (`supabase test new <nom>`).
- `supabase db lint --level warning --fail-on error`.
- `supabase gen types --lang typescript --local` (ou `--project-id` / `--linked`).
- `supabase functions deploy [nom]`, `supabase secrets set NAME=value` / `--env-file`, secrets locaux dans `supabase/functions/.env` (gitignoré).

## Realtime (guides/realtime/authorization)
- Canaux privés : `supabase.channel(topic, { config: { private: true } })` + politiques RLS sur `realtime.messages` utilisant `realtime.topic()` et `extension in ('broadcast','presence')`. **Ne pas** faire `alter table realtime.messages enable row level security` (déjà actif, erreur 42501). Désactiver « Allow public access » dans les réglages Realtime du projet. Politiques mises en cache par connexion.

## Cron (guides/cron)
- Supabase Cron = pg_cron : `cron.schedule(nom, '<cron>', $$sql$$)`, historique dans `cron.job_run_details`. ≤ 8 jobs simultanés, < 10 min chacun. Appel HTTP d'une Edge Function via pg_net (`net.http_post`).

## PostGIS (guides/database/extensions/postgis)
- `create extension postgis with schema extensions;` — jamais dans `public`. Type `extensions.geography(Point|LineString|Polygon, 4326)`, index GIST, opérateurs qualifiés `operator(extensions.<->)`. Fonctions avec `set search_path = ''` et noms qualifiés.

## Storage (guides/storage/security/access-control)
- Politiques sur `storage.objects` ; dossier par utilisateur : `(storage.foldername(name))[1] = (select auth.uid()::text)`.
- Transformations d'images : **pas sur le plan Free** → les avatars sont redimensionnés côté app avant envoi.
- Taille max d'upload : 50 Mo sur Free (limite globale du projet ; limite par bucket `file_size_limit`).

## Plans (supabase.com/pricing)
- **Free** : base 500 Mo, stockage 1 Go, egress 5 Go (+5 Go en cache), 50 000 MAU, 500 000 invocations de fonctions, 2 M messages Realtime / mois, 200 connexions Realtime simultanées, message ≤ 256 Ko, **pause après 1 semaine d'inactivité**, 2 projets actifs, **aucune sauvegarde automatique** (recommandé : `supabase db dump` régulier).
- **Pro** : dès 25 $/mois — 8 Go de disque, 100 Go stockage, 250 Go egress, 100 000 MAU, sauvegardes quotidiennes 7 jours, jamais en pause. PITR en option (100 $/mois / 7 jours).

## Régions (guides/platform/regions)
- UE : `eu-west-3` (Paris) ← retenu, `eu-central-1` (Francfort), `eu-west-1` (Irlande), `eu-north-1` (Stockholm). Londres et Zurich hors UE. Région non modifiable après création.

## Expo / React Native (tutorial with-expo-react-native, auth-google, auth-apple)
- `@supabase/supabase-js` ; options `autoRefreshToken: true, persistSession: true, detectSessionInUrl: false` ; `startAutoRefresh` / `stopAutoRefresh` selon `AppState`.
- SecureStore limité à 2048 octets par valeur → **LargeSecureStore** : clé AES dans `expo-secure-store`, session chiffrée dans le stockage clé-valeur.
- Google natif : `@react-native-google-signin/google-signin` → `signInWithIdToken({ provider: 'google', token: idToken })`. Client IDs Web (en premier), iOS, Android dans le fournisseur Google de Supabase ; SHA-1 Android.
- Apple : `expo-apple-authentication` → `signInWithIdToken({ provider: 'apple', token: identityToken, nonce })` (nonce brut à Supabase, haché SHA-256 à Apple). Nom complet seulement à la 1re connexion → `updateUser`.

## Environnement local de ce poste (constaté le 2026-12-01)
- **Pas de Docker ni de distribution WSL** → `supabase start`, `supabase test db`, `db lint` et `functions serve` ne tournent pas ici ; ils tournent dans la **CI GitHub Actions** (Docker disponible sur ubuntu-latest).
- Boucle locale rapide : **PGlite 0.6.1** + `@electric-sql/pglite-postgis` (PostGIS 3.7 vérifié) + `@electric-sql/pglite-pgtap` (devDependencies racine), avec un stub du schéma `auth`/`storage`/`realtime`. Les **mêmes fichiers pgTAP** (`supabase/tests/database/*.sql`) passent dans le harnais PGlite et dans `supabase test db` en CI.
- **Deno 2.9.6** installé (global npm) pour les tests des Edge Functions (`deno test`).
