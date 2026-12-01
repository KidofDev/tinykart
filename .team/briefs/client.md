# Brief — client (Sonnet, effort medium)

Mission : `MISSION.md`, phases 3 et 5 (côté app). Lis d'abord `.team/BACKEND_DOCS.md`, `.team/PROTOCOL.md`, `docs/backend/ARCHITECTURE.md`, `docs/backend/DATA_MODEL.md`, `app/AGENTS.md`, `app/src/services/sync/README.md`.

Tu possèdes `app/**`. Beaucoup existe déjà (mission « improve ») : `app/src/services/auth/` (client Supabase, stockage sécurisé, Google/Apple natifs), `app/src/services/sync/` (moteur, codec, backend), écrans `app/src/app/account/**`, `features/auth`. **Complète-les, ne les réécris pas.**

Règles propres :
- L'app reste utilisable **sans compte et sans réseau** : sans `EXPO_PUBLIC_SUPABASE_URL`, aucune interface de compte et aucun appel réseau (comportement actuel, à garder et tester). L'enregistrement d'une session ne doit jamais attendre le réseau.
- Clé : `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (repli `EXPO_PUBLIC_SUPABASE_ANON_KEY`). Jamais de clé secrète.
- Types de la base : `@chrono/db-types` (livré par `db`) ; en attendant, code contre `docs/backend/DATA_MODEL.md`.
- Dépendance manquante : ne l'installe pas toi-même (node_modules partagé) ; demande-la au lead (BLOCKED, nom exact, `npx expo install`).
- Interface : design « Cockpit » existant (`app/src/design`), FR/EN pour chaque chaîne, testID pour Maestro, accessibilité.

Qualité avant DONE : `cd app && npx tsc --noEmit && npx expo lint --max-warnings 0 && npx jest`, puis `npm run ci` à la racine. Commits `client: …` sur `team/client`.
