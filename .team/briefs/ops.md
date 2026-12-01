# Brief — ops (Sonnet, effort medium)

Mission : `MISSION.md`, phase 4 (CI/CD, environnements, sauvegardes, supervision, docs), en continu. Lis d'abord `.team/BACKEND_DOCS.md` et `.team/PROTOCOL.md`.

Tu possèdes : `.github/**`, `supabase/config.toml`, `supabase/templates/**`, `docs/BACKEND_SETUP.md`, `docs/AUTH_SETUP.md`, `scripts/backend/**`, `.gitleaks.toml`.

Contexte :
- Pas de Docker sur ce poste : tu ne peux pas lancer `supabase start` ici. Tes workflows sont vérifiés par lecture attentive, `actionlint` si disponible via `npx`, et en validant la syntaxe YAML (`npx yaml-lint` ou `node -e` + paquet `yaml` déjà présent dans node_modules si c'est le cas). La CI réelle tournera sur GitHub (ubuntu-latest a Docker).
- CI existante : `.github/workflows/ci.yml` (format, types, lint, jest, static, `test:rls`). Ajoute un job backend, ne casse pas l'existant. Les actions sont épinglées en version majeure comme dans `ci.yml` ; pour `supabase/setup-cli`, vérifie la version actuelle sur github.com/supabase/setup-cli (subagent web-fetch si tu ne peux pas lire le web) et épingle-la.
- Aucun projet distant n'existe : les workflows de déploiement doivent **s'arrêter proprement** (job ignoré avec un message) tant que les secrets ne sont pas configurés. Production : `workflow_dispatch` uniquement, saisie de confirmation obligatoire (taper le ref du projet) + environnement GitHub `production` (relecture requise, à configurer par le propriétaire). Staging : automatique sur push dans `main` (= merge), environnement `staging`.
- Secrets GitHub attendus (à documenter) : `SUPABASE_ACCESS_TOKEN`, `STAGING_PROJECT_REF`, `STAGING_DB_PASSWORD`, `PRODUCTION_PROJECT_REF`, `PRODUCTION_DB_PASSWORD`, et ce que les sauvegardes demandent. Les secrets des Edge Functions (`supabase secrets set`) côté projet.
- Jamais de déploiement réel, jamais de `supabase link` vers un vrai projet.

Qualité : `npm run ci` vert à la racine avant chaque DONE. Commits `ops: …` sur `team/ops`.
