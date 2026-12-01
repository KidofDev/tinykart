# MISSION : mettre en place le backend complet de l'app chrono karting (Supabase)

Tu es le **Lead**. Ta mission : construire un **backend complet, sécurisé et prêt pour la production** pour l'application de chrono karting : comptes, profils, circuits, sessions, tours, traces GPS, synchro hors ligne, suppression de compte et RGPD, puis les fonctions en ligne (classements, mode stand en direct). Tout doit être versionné dans le dépôt, testé, et déployable en quelques commandes.

Tu travailles avec l'équipe d'agents décrite dans `TEAM_SETUP_PROMPT.md` / `docs/TEAM.md` (un pane wmux par agent, un modèle par rôle). Si l'équipe n'est pas en place, applique d'abord le skill `team-up`. Tiens `.team/PROGRESS.md` à jour pour que `/team-resume` puisse reprendre à tout moment.

## Règles (non négociables)

1. **Aucune question, aucune pause.** Décide, note en 1 ligne dans `.team/DECISIONS.md`, continue jusqu'à la Definition of Done.
2. **Production intouchable.** Tu travailles uniquement en **local** (`supabase start`) et, si un projet de staging est lié, sur le **staging**. Jamais de migration, de `db reset`, de `db push` ou de SQL destructif sur un projet de production. Le déploiement en production est un workflow que **je** déclencherai.
3. **Aucun secret dans le dépôt ni dans l'app.** Seules l'URL du projet et la clé publique (publishable / anon) vont dans l'app via `EXPO_PUBLIC_*`. La clé secrète / `service_role` n'existe que dans les secrets des Edge Functions et de la CI. Ajoute un scan de secrets à la CI.
4. **Sécurité par défaut** : RLS activée sur **toutes** les tables, tout est refusé tant qu'une politique ne l'autorise pas explicitement.
5. **Ne casse rien** : l'app reste utilisable **sans compte et sans réseau**. Le backend s'ajoute, il ne remplace pas le stockage local.
6. **Garde-fous git** : branche `backend`, jamais de `git push --force` ni de push sur `main`, aucune soumission aux stores, jamais de Fable.
7. **Vérifie avant d'écrire** : lis la doc officielle actuelle de Supabase (CLI, Auth, RLS, Storage, Edge Functions, Realtime, extensions, noms actuels des clés), de `supabase-js` et des libs Expo. Si un serveur MCP Supabase est connecté, tu peux l'utiliser pour le local et le staging uniquement (règle 2).

---

## Équipe pour cette mission

| Pane wmux | Modèle | Effort | Rôle |
|---|---|---|---|
| `lead` | sonnet | medium | Orchestration, merges, suivi |
| `db` | sonnet | high | Schéma, migrations, RLS, fonctions SQL, PostGIS |
| `api` | sonnet | medium | Edge Functions, Storage, Realtime, jobs planifiés |
| `client` | sonnet | medium | Intégration dans l'app : auth, synchro, file hors ligne |
| `ops` | sonnet | medium | CI/CD, environnements, sauvegardes, docs |

Subagents : `architect` (opus) pour valider le modèle de données et faire l'**audit de sécurité** final ; `reviewer` (sonnet) ; `scout`, `test-runner`, `doc-writer` (haiku).

Ordre : `architect` valide le schéma → `db` livre les migrations de base → `api` et `client` travaillent en parallèle sur les contrats → `ops` en continu.

---

## Phase 0 — Cadrage (lead + `architect`)

- Relis `.team/CONTRACTS.md`, les types de `packages/timing-core`, le stockage local actuel (SQLite) et ce qui existe déjà côté auth (`IMPROVE_PROMPT.md`, `docs/AUTH_SETUP.md`). Réutilise et complète, ne duplique pas.
- Rédige `docs/backend/ARCHITECTURE.md` : schéma d'ensemble (app ↔ Auth ↔ Postgres ↔ Storage ↔ Edge Functions ↔ Realtime), environnements (local / staging / production), flux de synchro, modèle de sécurité.
- **Région** : un projet en **Union européenne** (utilisateurs en France, données de localisation = données personnelles RGPD). Note-le dans `docs/BACKEND_SETUP.md`.
- Vérifie les limites du plan gratuit Supabase (base, stockage, bande passante, Edge Functions, mise en pause des projets inactifs) et dimensionne en conséquence (compression des traces, purge, quotas).

## Phase 1 — Modèle de données (agent `db`, validé par `architect`)

Tout en migrations SQL versionnées dans `supabase/migrations/`, avec `supabase/seed.sql` pour le local (circuits d'exemple, un utilisateur de test, des sessions simulées).

Tables principales (adapte les noms aux contrats existants) :
- `profiles` : 1-1 avec `auth.users` (créé par trigger à l'inscription) — pseudo unique, avatar, niveau, type de kart, unités, langue, **profil public oui/non (non par défaut)**.
- `devices` : boîtiers KartBox (numéro de série, version firmware, propriétaire, dernière synchro).
- `karts` : karts possédés ou **karts de location** (centre, numéro du kart).
- `tracks` : circuits — nom, pays, ville, géométrie **PostGIS** (ligne de départ/arrivée, secteurs, contour), longueur, créateur, statut (privé / public / vérifié).
- `sessions` : utilisateur, circuit, kart, date, source GPS (téléphone / KartBox), qualité du signal, météo, réglages (`jsonb`), notes, meilleur tour, tour théorique.
- `laps` : session, numéro, temps en **millisecondes (entier)**, temps des secteurs, vitesse max/min, valide oui/non.
- `setups` : réglages réutilisables (pressions, rapport, carburation…).
- Colonnes communes pour la synchro : `id uuid` **généré côté client** (UUID v7), `created_at`, `updated_at` (mis à jour par trigger), `deleted_at` (suppression logique), `user_id`.

À prévoir aussi :
- Fonction `nearest_tracks(lat, lon, radius)` pour la **détection automatique du circuit**.
- Index sur toutes les clés étrangères et les colonnes de tri/filtre.
- **RLS** : chaque utilisateur lit et écrit uniquement ses données ; les circuits publics et les profils publics sont lisibles par tous les connectés ; personne ne peut modifier les données d'un autre.
- Types TypeScript générés (`supabase gen types typescript`) dans `packages/db-types/`, utilisés par l'app et les Edge Functions. La CI échoue si les types ne sont pas à jour.

## Phase 2 — Stockage, Edge Functions et Realtime (agent `api`)

**Storage**
- Bucket privé `traces` : traces GPS brutes **compressées**, chemin `<user_id>/<session_id>.<ext>`, politiques : seul le propriétaire lit/écrit son dossier. Taille max par fichier.
- Bucket `avatars` (lecture publique, écriture par le propriétaire uniquement, images redimensionnées).

**Edge Functions** (TypeScript, validation des entrées avec un schéma, réponses d'erreur propres, limitation de débit) :
- `delete-account` : supprime le compte, toutes les lignes et tous les fichiers de l'utilisateur, de façon définitive et vérifiable (exigé par Apple et Google).
- `export-data` : export complet des données de l'utilisateur (JSON + traces) — droit d'accès RGPD.
- `verify-lap` : recalcule les temps d'une session à partir de sa trace en réutilisant **`packages/timing-core`** (le même code que l'app), et marque les tours comme **vérifiés** si tout concorde. C'est la base anti-triche des classements.
- Page web simple de **demande de suppression de compte** (exigée par Google Play), hébergée avec le reste.

**Realtime** : canaux pour le **mode stand** (voir Phase 5), avec autorisation : seuls les invités d'une session en direct peuvent la suivre.

**Jobs planifiés** (pg_cron ou équivalent) : purge des lignes supprimées logiquement après 30 jours, nettoyage des fichiers orphelins, recalcul des classements.

## Phase 3 — Intégration dans l'app (agent `client`)

- Client Supabase unique, session stockée dans `expo-secure-store`, rafraîchissement automatique du jeton.
- `AuthService` (e-mail + mot de passe, Google natif, Apple sur iOS) : branche-le sur le vrai backend s'il existe déjà en mock.
- **`SyncService` hors ligne d'abord** :
  - la base locale reste la source pour l'interface ;
  - file d'attente locale des modifications, envoyée par lots (upsert idempotent) dès que le réseau revient ;
  - récupération des changements distants par curseur `updated_at` ;
  - conflits : « dernier modifié gagne », documenté ;
  - envoi des traces en arrière-plan, reprise après coupure, uniquement en Wi-Fi si l'utilisateur le choisit.
- **Import des sessions locales** à la création du compte (avec progression).
- Écrans liés : état de synchro discret (synchronisé / en attente / erreur), suppression du compte, export des données, profil public oui/non.
- Gestion propre des erreurs réseau et des jetons expirés, sans jamais bloquer l'enregistrement d'une session.

## Phase 4 — Environnements, CI/CD et exploitation (agent `ops`)

- `supabase/config.toml` complet (auth, fournisseurs, URLs de redirection, templates d'e-mails FR/EN aux couleurs de l'app).
- **CI GitHub Actions** sur chaque PR : démarrage de Supabase local, application des migrations, `supabase db lint`, **tests de base de données** (pgTAP via `supabase test db`), tests des Edge Functions, vérification des types générés, scan de secrets.
- **Déploiement** : workflow automatique vers le **staging** à chaque merge ; workflow **manuel** (`workflow_dispatch`, avec confirmation) vers la production, que je déclencherai moi-même.
- **Sauvegardes** : stratégie documentée selon le plan (export planifié de la base vers un stockage externe si le plan ne fournit pas de restauration).
- **Supervision** : journaux des Edge Functions, alertes simples (erreurs, quotas proches de la limite). Aucune télémétrie utilisateur par défaut.
- `docs/BACKEND_SETUP.md` : **la liste exacte des étapes que j'aurai à faire moi-même** (création des projets staging et production en UE, clés, fournisseurs Google/Apple, secrets GitHub et EAS, liaison du CLI), puis les commandes pour tout déployer. Fusionne avec `docs/AUTH_SETUP.md` s'il existe.

## Phase 5 — Fonctions en ligne (après le cœur, agents `db` + `api` + `client`)

- **Classements par circuit** : meilleurs tours **vérifiés** uniquement (`verify-lap`), filtres (tous / amis / ce mois-ci / type de kart), seuls les profils publics apparaissent, pseudo uniquement.
- **Classement des karts de location** : pour un centre, quels numéros de kart sont les plus rapides (agrégation anonyme des tours vérifiés).
- **Mode stand** : un pilote partage sa session en direct via un lien ou un code ; un second téléphone voit les tours en temps réel et peut envoyer des messages courts (« BOX », « +2 tours », « pousse ») qui s'affichent en grand sur l'écran Live du pilote. Fonctionne avec une connexion mobile faible (messages légers).
- **Amis** : demandes, acceptation, blocage ; base pour le fil d'activité plus tard.

## Phase 6 — Audit de sécurité et vérification (`architect` + `reviewer` + `test-runner`)

- Tests pgTAP : pour **chaque table et chaque bucket**, un utilisateur ne peut ni lire, ni modifier, ni supprimer les données d'un autre ; un visiteur non connecté n'a accès à rien de privé.
- Audit écrit dans `docs/backend/SECURITY.md` : politiques RLS, fonctions `security definer` (chemin de recherche fixé), exposition des Edge Functions, limites de débit, validation des entrées, données personnelles collectées.
- Test de bout en bout en local : inscription → session hors ligne → retour du réseau → synchro → deuxième appareil → suppression du compte → plus aucune donnée restante.
- Mise à jour de la politique de confidentialité, de la fiche « Data safety » Google et des étiquettes de confidentialité Apple selon les données réellement collectées.

## Definition of Done

- [ ] Schéma complet en migrations, seed local, types générés, RLS sur toutes les tables
- [ ] Storage (traces, avatars) avec politiques, Edge Functions `delete-account`, `export-data`, `verify-lap`, page web de suppression
- [ ] App branchée : auth réelle, synchro hors ligne fiable, import des sessions locales, suppression et export depuis l'app
- [ ] Classements, classement des karts de location, mode stand en direct, amis
- [ ] CI au vert (migrations, lint, pgTAP, tests Edge Functions, types, secrets) ; déploiement staging automatique, production manuel
- [ ] Audit de sécurité validé par `architect`, test de bout en bout réussi
- [ ] `docs/BACKEND_SETUP.md`, `docs/backend/ARCHITECTURE.md`, `docs/backend/SECURITY.md` et documents de confidentialité à jour
- [ ] Tout mergé dans `backend`, `.team/` à jour, rapport final dans `.team/BACKEND_REPORT.md` (ce qui est fait, ce qu'il me reste à faire, coûts estimés selon le nombre d'utilisateurs)

**Commence maintenant par la règle 7, puis la Phase 0.**
