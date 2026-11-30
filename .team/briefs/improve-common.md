# Mission « improve » — règles communes (à lire en premier, avec `_common.md`)

L'app Chrono Karting existe et marche (refonte `rebuild`). Mission : la rendre **nettement plus
intuitive et fluide**, ajouter un **onboarding complet** et des **comptes optionnels** (e-mail,
Google, Apple sur iOS) avec synchro cloud, **sans rien casser** (chrono, BLE KartBox, analyse,
export) et en restant prête à publier.

## Lis d'abord
- `.team/briefs/_common.md` : règles 1 à 12, toujours valables. Exceptions ci-dessous.
- `.team/UX_AUDIT.md` (audit de chaque écran) et `.team/PROGRESS.md` (tâches priorisées, numérotées).
- `.team/CONTRACTS.md`, section « Mission improve » : contrats, **périmètres de fichiers par agent**.
- `app/src/services/contracts.ts`, fin du fichier : `AuthService`, `SyncService`, `OnboardingState`, `PilotProfile`.
- `app/src/design/README.md` (design system) et `app/src/design/motion/index.tsx` (API motion, déjà utilisable).

## Différences avec `_common.md`
- Ta branche est `improve-<rôle>` (git interdit `improve/x` à côté de la branche `improve`), ton worktree `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-<rôle>`.
- `node_modules` du worktree est relié par jonctions au dépôt principal. **Ne fais jamais `rm -rf` dessus**
  et n'installe rien. Toutes les dépendances de la mission sont déjà là : supabase-js,
  google-signin 17, expo-apple-authentication, expo-secure-store, expo-intent-launcher, fflate,
  Reanimated 4.7, Gesture Handler 3.3, Skia.
- Ne modifie jamais les fichiers du lead : `contracts.ts`, `stores/settings.ts`, `i18n/index.ts`,
  `app.json`, `app.config.ts`, `package.json`, `.team/*` sauf ajout de lignes à `DECISIONS.md` et
  `IDEAS.md`. Si un contrat te gêne, écris-le dans « Demandes » de ton rapport final. N'attends
  pas de réponse : contourne localement.
- Les namespaces i18n `auth`, `sync` et `tips` existent déjà (fichiers `{}`). Les clés vont en FR et EN
  ensemble. `node scripts/check-i18n.mjs` doit rester vert.
- Les nouveaux `testID` doivent être cohérents avec `app/.maestro/check-testids.mjs` (lis-le) :
  `npm run test:static` à la racine du worktree.

## Principes UX (toute la mission)
- Une action principale évidente par écran, placée dans la zone du pouce. Démarrer une session
  prend **2 taps maximum** depuis l'ouverture.
- Divulgation progressive : le simple d'abord, l'avancé à un geste.
- Aucun cul-de-sac : chaque état vide dit quoi faire et porte le bouton pour le faire.
- Erreurs humaines : cause + solution, jamais de code brut.
- Annuler plutôt que confirmer : `useToast().show({ message, action: { label, onPress } })`.
- Squelettes (`Skeleton`) plutôt que spinners ou écrans vides.
- Libellés courts, vocabulaire du pilote, FR/EN complets.
- Accessibilité : cibles de 44 pt, rôles et libellés, contraste AA, `useMotion().reduced` respecté.
- **Le compte est optionnel** : tout doit marcher avec `getAuthService().configured === false`.
  C'est le cas de tous les tests et de toutes les builds sans `.env`.

## Qualité avant de finir (zéro erreur, zéro warning)
```
cd <worktree>/app && npx tsc --noEmit && npx expo lint --max-warnings 0 && npx jest
cd <worktree> && npx prettier --check . && npm run test:static
```
Les tests existants (378) restent verts. Ajoute des tests Jest pour ton code.

## Rapport final
Même format que `_common.md` : fait, vérifications, décisions, demandes, limites. Ajoute
**la liste des écrans touchés** pour que le lead refasse les captures « après ».
