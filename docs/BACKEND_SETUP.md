# Mise en service du backend (Supabase) — actions du propriétaire

Les comptes et la synchro sont **optionnels** : sans `app/.env` (ou sans secrets EAS), l'app se
comporte exactement comme avant (aucune interface de compte, aucun appel réseau). Ce document est
la liste **numérotée et complète** de ce que le propriétaire doit faire, dans l'ordre, puis les
commandes pour tout déployer. Rien de secret ne va dans l'app : l'URL du projet, la clé
**publishable** et des client IDs OAuth (publics) seulement.

Deux projets Supabase : **staging** (déployé automatiquement à chaque merge dans `main`) et
**production** (déployé à la main, avec confirmation). Les workflows ne font rien tant que les
secrets ne sont pas configurés.

## A. Checklist (dans l'ordre)

1. **Créer les deux projets** sur <https://supabase.com/dashboard> : `chrono-karting-staging` et
   `chrono-karting-prod`, région **`eu-west-3` (Paris)** (non modifiable après coup), mot de passe
   de base fort et différent pour chacun (gestionnaire de mots de passe). Plan Free au début :
   voir la section J (pause après 1 semaine d'inactivité, **aucune sauvegarde automatique** : le
   workflow `backup.yml` la remplace).
2. **Noter les références** : le _Project ref_ (Project Settings → General) de chacun, et créer un
   **jeton d'accès personnel** (<https://supabase.com/dashboard/account/tokens>, `sbp_…`).
3. **Clés** (Project Settings → API Keys), pour chaque projet : l'URL et la clé **publishable**
   (`sb_publishable_…`) iront dans l'app. La clé **secrète** (`sb_secret_…`) ne sert qu'aux Edge
   Functions et à la CI : ne la copie nulle part ailleurs.
4. **Environnements GitHub** (Settings → Environments) : crée **trois** environnements, car les
   secrets sont des **secrets d'environnement** (pas de secrets au niveau du dépôt) :
   - `staging` : sans relecture ;
   - `production` : **Required reviewers** = toi (relecture obligatoire) et *Deployment branches* =
     **`main` uniquement** (le workflow refuse de toute façon un autre ref) ;
   - `production-backup` : **sans relecture** (un job planifié ne peut pas attendre une validation) ;
     ne porte **que** des secrets sans pouvoir d'écriture (URI d'un rôle en lecture seule, clé
     publique de chiffrement) ;
   - **les trois** : _Deployment branches_ = **`main` uniquement**. Sinon un workflow poussé sur une
     autre branche pourrait lire les secrets et contourner la relecture de `production`.
5. **Secrets GitHub**, à créer *dans chaque environnement* (Environment secrets → *Add secret*) :

   | Environnement                    | Secret                                                         | Valeur                                                    |
   | -------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------- |
   | `staging`                        | `SUPABASE_ACCESS_TOKEN`, `STAGING_PROJECT_REF`, `STAGING_DB_PASSWORD` | jeton `sbp_…` de l'étape 2, ref et mot de passe staging    |
   | `production`                     | `SUPABASE_ACCESS_TOKEN`, `PRODUCTION_PROJECT_REF`, `PRODUCTION_DB_PASSWORD` | jeton, ref et mot de passe production                      |
   | `production-backup`              | `PRODUCTION_DB_URL`, `BACKUP_AGE_PUBLIC_KEY` | URI du **pooler, mode session** avec le rôle **`backup_ro`** en lecture seule (étape 5 bis) ; clé **publique** `age1…` (voir `scripts/backend/restore.md`) |
   | `production-backup` (facultatif) | `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_S3_REGION`, `BACKUP_S3_ENDPOINT` | bucket S3 compatible (Backblaze B2, Scaleway, R2…) |

   **Pas de jeton de compte dans `production-backup`** (audit S9) : `SUPABASE_ACCESS_TOKEN` vaut pour
   tout ton compte Supabase ; il n'est que dans `staging` et `production`. Idéalement, utilise pour le
   staging un **jeton distinct** (créé depuis un autre compte ou une autre organisation qui ne contient
   que le projet staging) : une fuite côté staging ne touche pas la production.

   **5 bis. Rôle de sauvegarde en lecture seule** (une fois, SQL Editor du projet de **production**,
   avec un mot de passe long et unique rangé dans le gestionnaire de mots de passe) :

   ```sql
   create role backup_ro login password '<mot-de-passe-long>' bypassrls;
   grant pg_read_all_data to backup_ro;
   alter role backup_ro set default_transaction_read_only = on;
   ```

   `pg_read_all_data` donne la lecture de toutes les tables sans aucune écriture ; `bypassrls` est
   nécessaire, sinon la RLS rendrait le dump vide ou partiel. Construis l'URI du **pooler en mode
   session** (Connect → Session pooler) avec l'utilisateur `backup_ro.<ref>` :
   `postgresql://backup_ro.<ref>:<mot-de-passe>@<hôte-pooler>:5432/postgres` → secret
   `PRODUCTION_DB_URL`. Vérifie : `psql "$URI" -c "create table t(a int)"` doit échouer. Limite
   connue : les **rôles personnalisés** ne sont pas lisibles sans droits élevés, `roles.sql` est alors
   un fichier-commentaire ; les rôles Supabase existent déjà dans un projet neuf.

   **Garde-fou staging** : crée aussi une **variable** (pas un secret) au niveau du dépôt
   (Settings → Secrets and variables → Actions → *Variables*) : `PRODUCTION_PROJECT_REF` = ref de la
   production (identifiant non secret). `deploy-staging.yml` refuse de tourner si `STAGING_PROJECT_REF`
   lui est égal : impossible de déployer le staging sur la production par erreur de copier-coller.

6. **Protéger `main`** (Settings → Branches) : exiger les vérifications `CI` et `Backend`.
7. **SMTP de production** (obligatoire : l'expéditeur intégré de Supabase est limité aux tests, et
   `config.toml` limite à 30 e-mails/h) : Authentication → Emails → SMTP Settings, avec un service
   transactionnel (Brevo, Postmark, Amazon SES…), expéditeur `no-reply@<ton-domaine>`, nom « Chrono Karting ».
8. **Auth** : URL de redirection et modèles d'e-mails (section B). Les réglages viennent de
   `supabase/config.toml`, poussés par `supabase config push` (étape 14).
9. **Google** (section C) et **Apple** (section D) : consoles, puis client IDs et secrets.
10. **Realtime (mode stand privé)** : Project Settings → Realtime settings (ou Realtime → Settings) →
    **désactiver « Allow public access »**, sur **chaque** projet. Le mode stand n'utilise que des canaux
    **privés** `stand:<id>` : l'accès est décidé par RLS sur `realtime.messages`
    (`private.can_access_stand`) ; avec l'accès public activé, ces politiques seraient contournées.
    Aucun message ni position n'est stocké. Vérification : un client sans compte qui s'abonne à un
    canal `stand:…` doit être refusé.
11. **Extensions** (Database → Extensions) : activer **`pg_cron`** (Supabase Cron) et **`pg_net`** ;
    `postgis` est créé par les migrations (schéma `extensions`).
12. **Secrets des Edge Functions et du Vault** (jamais dans le dépôt), **par projet** (staging et
    production, valeurs différentes) :
    - secret Edge `ALLOWED_ORIGINS` (origines autorisées par CORS : l'origine GitHub Pages de la page
      de suppression, par ex. `https://<toi>.github.io`, séparées par des virgules) :
      `npx supabase secrets set --remote=<ref> ALLOWED_ORIGINS=https://<toi>.github.io`
      (ou `--env-file supabase/functions/.env.<env>`, fichier ignoré par git). Les noms ne peuvent
      pas commencer par `SUPABASE_` ;
    - secrets **Vault** lus par les tâches Cron (SQL Editor du projet, une seule fois) :
      `select vault.create_secret('https://<ref>.supabase.co', 'project_url');` et
      `select vault.create_secret('<clé secrète sb_secret_…>', 'cron_secret_key');`
      (la clé **secrète** du projet, étape 3 ; elle ne quitte jamais Supabase). Pour une rotation :
      `vault.update_secret`.
13. **Secrets EAS** (builds cloud) : `EXPO_PUBLIC_SUPABASE_URL` et
    `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (section E), un jeu par environnement EAS
    (`development` et `preview` → staging ; `production` → production).
14. **Premier déploiement** (section F) : staging d'abord, vérification, puis production.
15. **Page de suppression de compte** pour Google Play (section G : `config.js`, URL de redirection Auth) et mise à jour de
    `docs/privacy.md`.
16. **Test de restauration** de sauvegarde sur un projet jetable (`scripts/backend/restore.md`).
17. **Vérification finale** (section H).

## B. Réglages Auth (`supabase/config.toml`)

Le fichier décrit déjà : `site_url = chronokart://`, redirections `chronokart://**`, jeton d'accès à
durée de vie courte (15 min, Realtime ré-autorise à chaque renouvellement), confirmation d'e-mail
obligatoire, mot de passe 8 caractères lettres + chiffres, renvoi limité à 60 s, **cinq modèles
d'e-mails** (confirmation, lien magique, récupération, changement d'adresse, ré-authentification) aux
couleurs « Cockpit », en français ou en anglais selon `user_metadata.locale`, fournisseurs Google et
Apple. Les modèles sont générés par `node scripts/backend/gen-email-templates.mjs` (puis
`npx prettier --write supabase/templates`) : modifie le script, pas les HTML.

Les valeurs secrètes viennent de variables d'environnement lues par la CLI. Crée `supabase/.env`
(ignoré par git, **ne le commite pas**) :

```sh
# client IDs Google séparés par des virgules : WEB d'abord, puis iOS, puis Android
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=xxx-web.apps.googleusercontent.com,xxx-ios.apps.googleusercontent.com,xxx-android.apps.googleusercontent.com
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=<secret du client Web>
# bundle ID iOS (et Services ID si un jour connexion web)
SUPABASE_AUTH_EXTERNAL_APPLE_CLIENT_ID=io.github.kidofdev.chronokart
SUPABASE_AUTH_EXTERNAL_APPLE_SECRET=<JWT secret Apple, voir section D>
```

Puis (étape 14) : `npx supabase config push --remote=<ref>` pousse auth, fournisseurs et modèles vers
le projet hébergé. Si tu préfères le tableau de bord, reporte les mêmes valeurs dans
**Authentication → URL Configuration**, **Sign In / Providers** et **Emails → Templates**.

| Champ         | Valeur                                                                           |
| ------------- | -------------------------------------------------------------------------------- |
| Site URL      | `chronokart://`                                                                  |
| Redirect URLs | `chronokart://**`, `chronokart://account/callback`, `chronokart://account/reset` |

## C. Google (connexion native, sans navigateur)

Dans <https://console.cloud.google.com> (un projet dédié « Chrono Karting ») :

1. **APIs & Services → OAuth consent screen** : type *External*, nom « Chrono Karting », e-mail de
   support, logo de l'app, domaines autorisés : `supabase.co` et ton domaine ; liens vers la
   politique de confidentialité (`docs/privacy.md` publiée) ; scopes `openid`, `email`,
   `profile` uniquement. Publie l'écran (statut *In production*).
2. **Credentials → Create credentials → OAuth client ID**, trois fois :
   - **Web application** : nom « Supabase ». *Authorized redirect URI* :
     `https://<ref-du-projet>.supabase.co/auth/v1/callback`. Garde le **client ID** (c'est
     `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, l'audience des jetons) et le **secret** (côté Supabase
     seulement).
   - **iOS** : bundle ID `io.github.kidofdev.chronokart`. Garde le client ID
     (`EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`) et son **iOS URL scheme** (forme inversée
     `com.googleusercontent.apps.xxx`, `EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME`).
   - **Android** : package `io.github.kidofdev.chronokart` et l'empreinte **SHA-1**. Il en faut
     **deux** (un client Android par empreinte) :
     - SHA-1 du keystore EAS : `eas credentials -p android` → *Keystore* → SHA1 Fingerprint ;
     - SHA-1 de la **clé de signature d'app Google Play** : Play Console → *Test and release →
       App integrity → App signing* (Play re-signe l'app installée depuis le store).
     L'app Android n'utilise pas ces client IDs directement : Google les vérifie à partir du
     package et de la signature. Sans eux : erreur `DEVELOPER_ERROR`.
3. Dans Supabase, provider Google : *Client IDs* = la liste séparée par des virgules (Web, iOS,
   Android…), *Client Secret* = secret du client Web, **Skip nonce checks** activé (le SDK iOS de
   Google ne transmet pas de nonce). C'est ce que fait `config.toml`.

## D. Apple (iOS uniquement)

Dans <https://developer.apple.com/account> :

1. **Identifiers → App IDs** : `io.github.kidofdev.chronokart`, coche **Sign in with Apple**
   (*Enable as a primary App ID*). `app.config.ts` déclare déjà `usesAppleSignIn` et le plugin
   `expo-apple-authentication` : refais un build EAS après ce changement.
2. **Identifiers → Services IDs** : `io.github.kidofdev.chronokart.web`, coche Sign in with Apple,
   domaine `<ref-du-projet>.supabase.co`, *Return URL*
   `https://<ref-du-projet>.supabase.co/auth/v1/callback`. (Utile pour une future connexion web
   et pour générer le secret ; la connexion native iOS n'en dépend pas.)
3. **Keys → +** : clé avec **Sign in with Apple** liée à l'App ID ; télécharge le fichier `.p8`
   (une seule fois), note le **Key ID** et ton **Team ID**. Range le `.p8` dans ton gestionnaire de
   secrets, jamais dans le dépôt.
4. Supabase → provider Apple : *Client IDs* = `io.github.kidofdev.chronokart` (ajoute le Services
   ID séparé par une virgule si tu l'utilises), *Secret Key (for OAuth)* = JWT généré à partir du
   `.p8` (outil de génération dans la doc Supabase « Login with Apple » ; il expire au bout de
   6 mois, mets un rappel). Le flux natif iOS vérifie le nonce : rien d'autre à régler.

## E. Variables de l'app et secrets EAS

`app/.env` (copie de `app/.env.example`, toutes valeurs publiques) :

```sh
EXPO_PUBLIC_SUPABASE_URL=https://<ref-du-projet>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=xxx-web.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=xxx-ios.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME=com.googleusercontent.apps.xxx-ios
```

- Sans URL ou sans clé : comptes désactivés (comportement actuel).
- Sans client Web Google : bouton Google masqué. Sur iOS, sans client iOS : bouton Google masqué.
- Le bouton Apple n'apparaît que sur iOS, et seulement si l'appareil le permet.
- Les anciennes clés `anon` / `service_role` (JWT) marchent encore (dépréciation annoncée début
  2027) : l'app accepte `EXPO_PUBLIC_SUPABASE_ANON_KEY` en repli, mais utilise la clé publishable.

`app/.env` ne part pas dans les builds EAS : crée chaque variable dans l'environnement EAS (elles
sont publiques) :

```sh
cd app
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value sb_publishable_xxx --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value xxx-web.apps.googleusercontent.com --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID --value xxx-ios.apps.googleusercontent.com --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME --value com.googleusercontent.apps.xxx-ios --visibility plaintext
```

Répète avec `--environment preview` et `development` en utilisant l'URL et la clé du **staging**.
Vérifie avec `eas env:list --environment production`.

## F. Déployer

Prérequis : CLI Supabase (`npx supabase`, version 3.4.0 déjà en devDependency du dépôt) et
`SUPABASE_ACCESS_TOKEN` dans l'environnement.

**Via GitHub (recommandé)**

- **Staging** : automatique à chaque merge dans `main` (workflow _Deploy staging_ : migrations puis
  Edge Functions). Relançable à la main (Actions → Deploy staging → _Run workflow_).
- **Production** : Actions → **Deploy production** → _Run workflow_ → tape le **ref du projet de
  production** dans « confirm » → valide la relecture de l'environnement `production`. Le journal
  affiche d'abord `db push --dry-run`, puis applique.

**À la main (dépannage)**

```sh
export SUPABASE_ACCESS_TOKEN=sbp_xxx
export SUPABASE_DB_PASSWORD=<mot-de-passe-base>
npx supabase link --project-ref <ref>
# les fonctions importent des dossiers hors de supabase/functions : --use-api bundle côté serveur, sans Docker
npx supabase db push --remote --dry-run        # lire la liste
npx supabase db push --remote --yes
npx supabase config push --remote=<ref>        # Auth, fournisseurs, modèles (lit supabase/.env)
npx supabase functions deploy --use-api --remote --yes      # toutes les fonctions
npx supabase secrets set --remote=<ref> --env-file supabase/functions/.env.<env>
```

**Piège CLI 3.x** : `db push`, `db dump`, `db lint`, `gen types` et `db reset` visent la base **locale** par défaut. Pour un projet distant, ajoute toujours `--remote` (ou `--remote=<ref>`).

Interdits : `supabase db reset --remote`, tout `drop` / `truncate` manuel sur la production. Les
migrations déjà publiées ne se modifient jamais : on ajoute une migration.

**Local** (Docker Desktop requis, absent du poste de développement actuel : la CI GitHub le fait)

```sh
npx supabase start && npx supabase db reset && npx supabase test db
npx supabase db lint --level warning --fail-on error
```

## G. Page de suppression de compte (Google Play)

Google Play exige une URL publique expliquant comment supprimer son compte :
`docs/delete-account/index.html` (FR/EN, statique).

1. **Remplace l'adresse placeholder** `privacy@example.com` (quatre occurrences : les deux liens
   `mailto:` et leur texte, FR et EN) par ta vraie adresse de contact confidentialité.
2. Publie la page (GitHub Pages du dépôt, ou ton site), par ex.
   `https://<toi>.github.io/<depot>/delete-account/`.
3. Play Console → _App content → Data safety → Data deletion_ : colle cette URL. Déclare aussi
   les nouvelles données (e-mail, identifiants de compte, sessions GPS sauvegardées) dans _Data
   safety_ et mets à jour `docs/privacy.md`.
4. **Configuration de la page** : renseigne `docs/delete-account/config.js` avec l'URL du projet de
   **production** et sa clé **publishable** (publiques ; jamais la clé secrète).
5. **Auth → URL Configuration → Redirect URLs** : ajoute l'URL publique de la page (par ex.
   `https://<toi>.github.io/<depot>/delete-account/`), sinon le retour de connexion Google / lien
   magique vers la page est refusé. Ajoute la même URL dans `additional_redirect_urls` de
   `supabase/config.toml` (puis `supabase config push --remote=<ref>`).
6. Les demandes reçues par e-mail se traitent dans Supabase : **Authentication → Users →** l'utilisateur
   **→ Delete user** (les tables suivent par cascade).

## H. Vérification finale

1. `cd app && npx expo start` avec `app/.env` rempli (build de dev : `eas build --profile development`,
   les modules natifs Google / Apple ne tournent pas dans Expo Go).
2. Réglages → Compte → **Créer un compte / Se connecter** → e-mail : inscription, e-mail reçu
   (dans la langue de l'app, aux couleurs « Cockpit »), lien ouvert **sur le téléphone** → retour
   dans l'app, connecté.
3. Se déconnecter, se reconnecter ; « Mot de passe oublié ? » → lien → écran « Nouveau mot de passe ».
4. Google (Android release signé Play **et** build EAS) puis Apple (iPhone réel).
5. Faire une session (simulateur), attendre ~5 s après la fin : **Synchroniser maintenant**
   affiche « À jour » ; la ligne apparaît dans `sessions` (Table Editor) avec `fixes_gz` rempli.
6. Deuxième téléphone (ou réinstallation) avec le même compte : la session revient avec sa trace.
7. Supprimer la session sur un téléphone → elle disparaît sur l'autre après synchro ; en base il ne
   reste qu'une ligne vide avec `deleted_at`.
8. **Exporter mes données** → fichier JSON partagé. **Supprimer mon compte** (taper SUPPRIMER) →
   l'utilisateur disparaît de _Authentication → Users_ et toutes ses lignes avec lui ; les sessions
   restent sur le téléphone.
9. Build sans `.env` : aucune section Compte dans Réglages, aucun appel réseau (vérifié par les tests).
10. Actions → **Backup production** → _Run workflow_ : un artefact chiffré apparaît ; restaure-le sur
    un projet jetable (`scripts/backend/restore.md`).

## I. Sauvegardes, supervision et journaux

- **Sauvegardes** (plan Free : aucune automatique) : `backup.yml`, chaque nuit à 03:17 UTC :
  `supabase db dump --remote=<URI du rôle backup_ro>` (schéma et données ; rôles au mieux) de la production, **sans jeton de compte ni droit d'écriture**, chiffré avec `age`, artefact GitHub
  conservé **30 jours** ; copie S3 compatible facultative (secrets `BACKUP_S3_*`). Les fichiers du
  Storage ne sont pas dans le dump. Le plan **Pro** (dès 25 $/mois) apporte 7 jours de sauvegardes
  quotidiennes et supprime la pause d'inactivité : à envisager dès les premiers vrais utilisateurs.
- **Quotas** : `monitor.yml` (chaque jour) mesure base, stockage et comptes de la production
  (secret d'environnement `PRODUCTION_DB_URL`) et ouvre une issue GitHub au-delà de **80 %** d'un quota Free
  (base 500 Mo, stockage 1 Go, 50 000 comptes créés : un majorant des MAU). La sortie réseau (egress, 5 Go) n'a pas d'API vérifiée :
  regarde **Organization → Usage** dans le tableau de bord chaque semaine.
- **Journaux des Edge Functions** : tableau de bord → **Edge Functions →** la fonction → **Logs**.
  Aucune télémétrie utilisateur n'est collectée par l'app ni par les workflows : seulement des
  totaux de ressources.

## J. Limites du plan Free (supabase.com/pricing, vérifiées le 2026-12-01)

Base 500 Mo, stockage 1 Go, egress 5 Go, 50 000 MAU, 500 000 invocations de fonctions, 2 M messages
Realtime par mois, 200 connexions Realtime simultanées, **pause après 1 semaine d'inactivité**,
2 projets actifs (staging + production = les deux), **pas de transformations d'images** (les avatars
sont redimensionnés dans l'app) et pas de sauvegarde automatique.

## K. Récapitulatif : tous les secrets et variables, avec leur étape

| Nom | Où | Étape | Rôle |
| --- | --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | secret d'environnement GitHub (`staging` et `production` seulement) | 2, 5 | jeton `sbp_…` de la CLI en CI |
| `STAGING_PROJECT_REF`, `STAGING_DB_PASSWORD` | secrets de l'environnement `staging` | 5 | déploiement staging |
| `PRODUCTION_PROJECT_REF`, `PRODUCTION_DB_PASSWORD` | secrets de l'environnement `production` | 5 | déploiement |
| `PRODUCTION_PROJECT_REF` (**variable**, pas secret) | variable de dépôt | 5 | garde-fou : le staging refuse le ref de production |
| `BACKUP_AGE_PUBLIC_KEY` | secret de `production-backup` | 5 | chiffrement des sauvegardes |
| `PRODUCTION_DB_URL` | secret de `production-backup` (rôle `backup_ro`, lecture seule) | 5, 5 bis | sauvegarde et supervision des quotas |
| `BACKUP_S3_*` (5 secrets) | secrets de `production-backup` (facultatif) | 5 | copie hors GitHub |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` / `_SECRET`, `SUPABASE_AUTH_EXTERNAL_APPLE_CLIENT_ID` / `_SECRET` | `supabase/.env` local, lu par `supabase config push` | 9, B | connexion Google / Apple |
| SMTP (hôte, utilisateur, mot de passe) | Dashboard → Authentication → SMTP | 7 | e-mails de production |
| `ALLOWED_ORIGINS` | secret **Edge Functions** de chaque projet (`supabase secrets set`) | 12 | CORS des fonctions (page de suppression) |
| `project_url`, `cron_secret_key` | secrets **Vault** de chaque projet (`vault.create_secret`) | 12 | les tâches Cron appellent les Edge Functions (`cron_secret_key` = clé **secrète** du projet) |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `app/.env` et secrets EAS | 13, E | l'app (clé `ANON` acceptée en repli) |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `_IOS_CLIENT_ID`, `_IOS_URL_SCHEME` | `app/.env` et secrets EAS | 13, C, E | connexion Google dans l'app |
| `docs/delete-account/config.js` (URL + clé publishable) | fichier publié avec la page | 15, G | page publique de suppression |
| « Allow public access » (Realtime) | réglage de chaque projet | 10 | mode stand privé |
| `pg_cron`, `pg_net` | extensions de chaque projet | 11 | tâches planifiées |

Tests de bout en bout : le job `e2e` de `backend.yml` n'a besoin d'aucun secret (clés locales de
`supabase start`, lues avec `supabase status -o env`).

## L. Checklist de mise en production (propriétaire)

À cocher **avant** de pousser en production. Chaque point dit où cliquer et comment vérifier.

**C1 — CI verte.** Sur GitHub → Actions → workflow « Backend » (branche `main` ou `backend`) :
les jobs « Base (reset, lint, pgTAP, types) », « Edge Functions » et « Bout en bout » doivent être
**tous verts**. Le lint SQL est celui qui bloque le plus souvent : en cas d'échec, les annotations
de l'exécution (page de résumé, sans ouvrir les journaux) donnent pour chaque erreur la fonction, le
message, le contexte et la requête (`scripts/backend/lint-sql.mjs`).

**S9-r — Environnements GitHub** (Settings → Environments, pour `staging`, `production` et
`production-backup`) :

- [ ] **Deployment branches and tags** → « Selected branches and tags » → ajouter la règle `main`
      uniquement (pas « All branches »).
- [ ] `production` : **Required reviewers** coché avec ton compte (relecture avant chaque déploiement),
      et « Prevent self-review » décoché si tu es seul.
- [ ] `production-backup` : contient `PRODUCTION_DB_URL` et `BACKUP_AGE_PUBLIC_KEY` (+ `BACKUP_S3_*`) et
      **aucun** `SUPABASE_ACCESS_TOKEN`, `PRODUCTION_DB_PASSWORD` ni ref de projet.
- [ ] `staging` : son `SUPABASE_ACCESS_TOKEN` n'ouvre que le projet staging (jeton distinct, étape 5).
- [ ] Secrets de dépôt : Settings → Secrets and variables → Actions → l'onglet « Secrets » ne contient
      rien d'autre que ce que le tableau de la section K liste.

**S9-r — Rôle `backup_ro`** (étape 5 bis), test de connexion en lecture seule, à lancer depuis ton
poste avec l'URI `PRODUCTION_DB_URL` :

```bash
psql "$PRODUCTION_DB_URL" -c "select current_user, current_setting('transaction_read_only');"
#  attendu : backup_ro | on
psql "$PRODUCTION_DB_URL" -c "create table zz_test(a int);"
#  attendu : ERROR: cannot execute CREATE TABLE in a read-only transaction
psql "$PRODUCTION_DB_URL" -c "delete from public.sessions where false;"
#  attendu : ERROR: permission denied for table sessions (aucune ligne visée : `where false`)
psql "$PRODUCTION_DB_URL" -c "drop table if exists zz_test;"
#  attendu : NOTICE « n'existe pas » (la table n'a jamais été créée) ; rien à nettoyer
psql "$PRODUCTION_DB_URL" -tc "select count(*) from public.sessions;"
#  attendu : un nombre égal au vrai total (si 0 alors qu'il y a des données, `bypassrls` manque)
```

La garantie de lecture seule vient de **l'absence de droits d'écriture**, pas de
`default_transaction_read_only`, qui n'est qu'un réglage par défaut (une session peut le lever avec
`set default_transaction_read_only = off`). Vérifie les droits dans `psql` : `\dp public.*` ne doit
montrer, pour `backup_ro`, aucun `a` (INSERT), `w` (UPDATE) ni `d` (DELETE), seulement `r` (SELECT).

- [ ] Les 5 commandes donnent le résultat attendu et `\dp` ne montre que `r` pour `backup_ro`.
- [ ] Actions → « Sauvegarde » → Run workflow : l'exécution est verte et l'artefact chiffré existe.

**R1 — Realtime « Allow public access » désactivé** (chaque projet, staging **et** production) :

1. Ouvre le projet sur supabase.com.
2. Menu de gauche → **Realtime** (icône éclair) → onglet **Settings** (en haut de la page, à côté de
   « Inspector » et « Policies »). Variante : Project Settings → Realtime.
3. Dans la section « Channel restrictions », l'interrupteur **« Allow public access »** doit être
   **éteint** (gris, à gauche). S'il est vert, clique dessus, puis **Save changes** en bas de la section.
4. Recharge la page : l'interrupteur doit rester éteint.

- [ ] Staging : « Allow public access » éteint.
- [ ] Production : « Allow public access » éteint.
- [ ] Test : un client sans compte qui s'abonne à un canal `stand:<id>` est refusé (section H).
