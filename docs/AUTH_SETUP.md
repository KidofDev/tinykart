# Comptes et synchro cloud — mise en service (propriétaire)

Les comptes sont **optionnels**. Sans fichier `app/.env` (ou sans secrets EAS), l'app se comporte
exactement comme avant : aucune interface de compte, aucun appel réseau. Ce document liste, dans
l'ordre, ce que le propriétaire doit faire pour activer Supabase, Google et Apple.

Rien de secret ne va dans l'app : seulement l'URL du projet, la clé **publishable** et des client
IDs OAuth (publics). La clé `service_role` et les secrets OAuth restent côté Supabase.

## 1. Projet Supabase

1. Crée un projet sur <https://supabase.com/dashboard> : **région UE** (par ex. `eu-west-3` Paris
   ou `eu-central-1` Francfort), mot de passe de base de données fort (gestionnaire de mots de passe).
2. Installe la CLI (`npm i -g supabase` sur ton poste, pas dans le dépôt) puis, à la racine du dépôt :
   ```sh
   supabase login
   supabase link --project-ref <ref-du-projet>
   supabase db push            # applique supabase/migrations/*.sql
   ```
3. Vérifie dans **Table Editor** que `profiles`, `tracks`, `sessions`, `laps`, `setups`, `karts`
   existent avec **RLS activé** (cadenas) et que **Database → Functions** contient `sync_upsert` et
   `delete_my_account`.
4. **Project Settings → API keys** : copie l'URL du projet et la clé **publishable**
   (`sb_publishable_…`). Ne copie jamais la clé `service_role` / `secret`.
5. **SMTP de production** (obligatoire : l'expéditeur intégré de Supabase est limité aux tests) :
   **Authentication → Emails → SMTP Settings**, avec un service transactionnel (Brevo, Postmark,
   Amazon SES…), expéditeur `no-reply@<ton-domaine>`, nom « Chrono Karting ».

## 2. Réglages Auth (fichier `supabase/config.toml`)

Le fichier décrit déjà : `site_url = chronokart://`, redirections `chronokart://**`, confirmation
d'e-mail obligatoire, mot de passe 8 caractères lettres + chiffres, renvoi limité à 60 s, modèles
d'e-mails bilingues (`supabase/templates/*.html`), providers Google et Apple.

Les valeurs secrètes viennent de variables d'environnement lues par la CLI. Crée `supabase/.env`
(ignoré par git, **ne le commite pas**) :

```sh
# client IDs Google séparés par des virgules : WEB d'abord, puis iOS, puis Android
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=xxx-web.apps.googleusercontent.com,xxx-ios.apps.googleusercontent.com,xxx-android.apps.googleusercontent.com
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=<secret du client Web>
# bundle ID iOS (et Services ID si un jour connexion web)
SUPABASE_AUTH_EXTERNAL_APPLE_CLIENT_ID=io.github.kidofdev.chronokart
SUPABASE_AUTH_EXTERNAL_APPLE_SECRET=<JWT secret Apple, voir §4 ; facultatif pour l'iOS natif seul>
```

Puis : `supabase config push` (pousse auth, providers et modèles vers le projet hébergé). Si tu
préfères le tableau de bord, reporte les mêmes valeurs dans **Authentication → URL Configuration**,
**Sign In / Providers** et **Emails → Templates** (colle le HTML des fichiers `supabase/templates`).

URLs de redirection à avoir dans **Authentication → URL Configuration** :

| Champ         | Valeur                                                                          |
| ------------- | ------------------------------------------------------------------------------- |
| Site URL      | `chronokart://`                                                                 |
| Redirect URLs | `chronokart://**`, `chronokart://account/callback`, `chronokart://account/reset` |

## 3. Google (connexion native, sans navigateur)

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

## 4. Apple (iOS uniquement)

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

## 5. Variables de l'app (`app/.env`, toutes publiques)

Copie `.env.example` en `app/.env` et remplis :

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

## 6. Secrets EAS (builds cloud)

`app/.env` ne part pas dans les builds EAS. Crée chaque variable dans l'environnement EAS (elles
sont publiques, visibilité *plaintext* ou *sensitive* au choix) :

```sh
cd app
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value sb_publishable_xxx --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value xxx-web.apps.googleusercontent.com --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID --value xxx-ios.apps.googleusercontent.com --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME --value com.googleusercontent.apps.xxx-ios --visibility plaintext
```

Répète avec `--environment preview` (et `development`) pour les autres profils. Vérifie avec
`eas env:list --environment production`.

## 7. Page de suppression de compte (Google Play)

Google Play exige une URL publique expliquant comment supprimer son compte :
`docs/delete-account/index.html` (FR/EN, statique).

1. **Remplace l'adresse placeholder** `privacy@example.com` (quatre occurrences : les deux liens
   `mailto:` et leur texte, FR et EN) par ta vraie adresse de contact confidentialité.
2. Publie la page (GitHub Pages du dépôt, ou ton site), par ex.
   `https://<toi>.github.io/<depot>/delete-account/`.
3. Play Console → *App content → Data safety → Data deletion* : colle cette URL. Déclare aussi
   les nouvelles données (e-mail, identifiants de compte, sessions GPS sauvegardées) dans *Data
   safety* et mets à jour `docs/privacy.md` (lead).
4. Les demandes reçues par e-mail se traitent dans Supabase : **Authentication → Users →** l'utilisateur
   **→ Delete user** (les tables suivent par cascade).

## 8. Vérification finale

1. `cd app && npx expo start` avec `app/.env` rempli (build de dev : `eas build --profile development`,
   les modules natifs Google / Apple ne tournent pas dans Expo Go).
2. Réglages → Compte → **Créer un compte / Se connecter** → e-mail : inscription, e-mail reçu
   (bilingue, aux couleurs de l'app), lien ouvert **sur le téléphone** → retour dans l'app, connecté.
3. Se déconnecter, se reconnecter ; « Mot de passe oublié ? » → lien → écran « Nouveau mot de passe ».
4. Google (Android release signé Play **et** build EAS) puis Apple (iPhone réel).
5. Faire une session (simulateur), attendre ~5 s après la fin : **Synchroniser maintenant**
   affiche « À jour » ; la ligne apparaît dans `sessions` (Table Editor) avec `fixes_gz` rempli.
6. Deuxième téléphone (ou réinstallation) avec le même compte : la session revient avec sa trace.
7. Supprimer la session sur un téléphone → elle disparaît sur l'autre après synchro ; en base il ne
   reste qu'une ligne vide avec `deleted_at`.
8. **Exporter mes données** → fichier JSON partagé. **Supprimer mon compte** (taper SUPPRIMER) →
   l'utilisateur disparaît de *Authentication → Users* et toutes ses lignes avec lui ; les sessions
   restent sur le téléphone.
9. Build sans `.env` : aucune section Compte dans Réglages, aucun appel réseau (vérifié par les tests).
