# Rapport — mission « improve » (2026-11-30)

Branche `improve` (depuis `rebuild`), non poussée. Agents ux, onboarding, auth, motion (vague 1) puis
qa (vague 2), tous fusionnés ; worktrees et branches `improve-*` supprimés.

## Vérifications
- `npm run ci` vert, qui couvre :
  - format, typecheck strict, ESLint (0 warning) ;
  - **531 tests app**, 34 protocole, 80 timing-core ;
  - testID et i18n (856 clés FR/EN) ;
  - **41 tests d'intrusion RLS** (`npm run test:rls`, PGlite).
- `npx expo export --platform android --platform ios` : bundles Hermes produits (7,3 Mo et 7,1 Mo).
- Non exécutable sur ce poste :
  - builds EAS natifs, car le compte Expo n'est pas connecté ;
  - Maestro et émulateur, car il n'y a pas de SDK Android ;
  - Supabase réel.

## Ce qui a changé
- **Intuitivité (ux)** : la référence est `UX_AUDIT.md`.
  - Démarrer est en bas, à portée du pouce, avec **2 taps maximum**, demande de permission comprise (testé).
  - Squelettes de chargement, erreurs qui donnent la cause et la solution.
  - Suppressions avec toast « Annuler ».
  - Écran de fin de session simplifié, avec « Voir l'analyse ».
  - Glisser pour passer d'un tour à l'autre.
  - États vides avec une action, tirer pour rafraîchir.
  - Réglages en mode simple ou avancé.
  - Profil pilote, aides contextuelles affichées une seule fois.
  - Termes KartBox techniques repliés.
- **Onboarding** : 8 étapes (bienvenue, compte, profil, permissions, matériel avec appairage guidé
  animé, circuit, tour d'essai guidé en simulateur, récapitulatif).
  - Il reprend où l'utilisateur s'était arrêté, chaque étape peut être passée, et on peut le relancer
    depuis Réglages → Revoir la présentation.
  - Les utilisateurs existants voient seulement « Quoi de neuf ».
- **Comptes (auth)** : Supabase, avec e-mail et mot de passe (vérification, renvoi, mot de passe
  oublié, lien magique), Google natif (`signInWithIdToken`) et Apple sur iOS (nonce).
  - La session est gardée dans SecureStore, découpée en morceaux.
  - Le compte est optionnel : sans `.env`, l'app reste 100 % hors ligne et n'affiche aucune interface
    de compte.
  - Synchronisation en arrière-plan avec file d'attente hors ligne, « dernier modifié gagne » côté
    serveur, suppressions conservées comme marqueurs.
  - Traces GPS compressées en gzip.
  - Import animé des sessions locales, export de mes données, déconnexion.
  - **Suppression du compte dans l'app**, sans clé `service_role`.
  - Page web de demande de suppression : `docs/delete-account/`.
- **Motion** : système documenté dans `design/motion/README.md`.
  - Composants : `PressableScale`, `FadeInItem`, `AnimatedNumber`, `Skeleton`, `Toast`, transitions de
    feuilles, `PullToRefresh` (chrono), `fpsProbe`.
  - Live : flash vert, rouge ou violet derrière les chiffres, avec retour haptique ; barre de delta
    animée sur le thread UI ; célébration sobre du meilleur tour.
  - Les tracés se dessinent et se fondent d'un tour à l'autre.
  - « Réduire les animations » est respecté et testé.
  - Live garde 0 rendu React par image.
- **Confidentialité et stores** (lead) :
  - `docs/privacy.md` (FR/EN) ;
  - Data Safety Play et étiquette Apple (`store/listing/*/data-safety.md`) ;
  - manifeste iOS ;
  - descriptions et notes de revue.

## Captures
- « Avant » : générées en simulateur web dans `scratchpad/audit-before/`.
- « Après » : **non générées**, la fin de mission a été accélérée à la demande du propriétaire. Pour
  les produire, reconstruire la preview web à partir de `improve` (branche `preview-web`, shims), ou
  lancer `npm run screenshots` (Maestro) sur un appareil.

## Idées
Voir `.team/IDEAS.md`, section improve : appairage guidé réutilisable, tour d'essai superposé au Live,
chrono de rafraîchissement, et d'autres.

## Points ouverts (16 bugs mineurs, `.team/BUGS.md`, aucun bloquant ni majeur)
Les plus utiles à corriger d'abord :
- fin d'onboarding non atomique ;
- double tap sur « Passer » ;
- session de démo enregistrée ;
- élément de synchro refusé et bloqué ;
- unité non synchronisée ;
- contraste du meilleur tour pendant le flash vert ;
- liste Sessions non virtualisée, 2× plus lente sur 200 sessions.

Chacun a un test `failing` ou une ligne dans BUGS.md.

## DoD — état
- [x] Audit UX, tâches prioritaires, démarrer en 2 taps
- [x] Onboarding 8 étapes, reprenable, passable, relançable, Quoi de neuf
- [x] Compte e-mail, Google, Apple, mot de passe oublié, déconnexion (code et tests ; pas vérifié sur appareil)
- [x] Mode sans compte intact, synchro avec RLS (testée), import local
- [x] Suppression du compte dans l'app et page web
- [x] Système de motion, Reduce Motion. 60 fps **non mesuré sur appareil** : protocole dans `PERF.md`
- [x] `docs/AUTH_SETUP.md`, confidentialité, fiches stores
- [~] Typecheck, lint, unitaires verts ; **E2E Maestro écrits mais non exécutés** ; **builds EAS non lancés** (bundles Hermes OK)
- [x] Branches fusionnées, worktrees nettoyés, `.team/` à jour

## Ce qu'il te reste à faire
1. `docs/AUTH_SETUP.md` :
   - créer le projet Supabase (UE), puis `supabase link` et `supabase db push` ;
   - créer les client IDs Google Web, iOS et Android (SHA-1 EAS et clé d'upload Play) ;
   - Apple : App ID, Services ID et clé .p8 ;
   - remplir `app/.env` et les variables EAS (`eas env:create`) ;
   - remplacer `privacy@example.com` dans `docs/delete-account/index.html` ;
   - publier la page de suppression et la politique de confidentialité.
2. `npx eas-cli@latest login`, puis `eas build --profile preview` pour Android et iOS, puis lancer
   les flows Maestro (`npm run test:e2e`) sur un appareil.
3. Créer un compte de démo pour la revue Apple et le renseigner dans `store/listing/*/review-notes.txt`.
4. Pousser `improve` et ouvrir la PR quand tu veux (rien n'a été poussé).
