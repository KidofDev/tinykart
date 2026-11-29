# Règles communes à tous les agents (à lire en premier)

Projet : **Chrono Karting** — appli mobile de chronométrage karting (Expo SDK 58 / RN 0.88 / TS strict) + boîtier GPS BLE **KartBox** (XIAO nRF52840 Sense + u-blox NEO-M9N). Refonte complète de la PWA `legacy/pwa/index.html`.

## Avant de coder, lis
- `.team/AUDIT.md` (existant, logique validée, protocole BLE v0)
- `.team/ARCHITECTURE.md` (stack, arborescence, flux de données)
- `.team/CONTRACTS.md` + les fichiers de contrat TS qu'il cite (ils compilent déjà)
- `app/AGENTS.md` (règles Expo : la doc a changé, vérifie la doc versionnée v58 sur https://docs.expo.dev/versions/v58.0.0/ avant d'utiliser une API Expo ; ne te fie pas à ta mémoire)

## Règles non négociables
1. **Ne pose aucune question.** Tu décides, tu ajoutes une ligne à `.team/DECISIONS.md` (`- AAAA-MM-JJ — [rôle] décision : raison`) et tu continues. Personne ne te répondra pendant ton travail.
2. **Travaille uniquement dans TON worktree** (chemin absolu donné dans ton brief), sur TA branche `rebuild-<rôle>`. Ne modifie jamais un autre worktree, ni le dépôt principal `.../tinykart`, ni `main`.
3. **Commit souvent** sur ta branche (petits commits, message clair, en français ou anglais), avec à la fin du message la ligne :
   `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
   **Jamais de `git push`**, jamais de `--force`, jamais de rebase de l'historique déjà commité d'une autre branche.
4. **Respecte ton périmètre de fichiers** (tableau « Ownership » de CONTRACTS.md). Tu peux lire tout le dépôt. Si tu as besoin d'un changement hors périmètre, écris-le dans ton rapport final (section « Demandes ») au lieu de le faire.
5. **Contrats** : code contre les types de `packages/timing-core/src/types.ts`, `packages/kartbox-protocol/src/index.ts`, `app/src/services/contracts.ts`, `app/src/design/contract.ts`. Ajouter un champ optionnel est permis (ligne `CONTRACT:` dans DECISIONS.md) ; renommer/supprimer est interdit.
6. **Dépendances : n'exécute JAMAIS `npm install`, `npm i`, `npx expo install`** : `node_modules` est partagé entre worktrees par des jonctions NTFS et le disque est presque plein (14 Go). Déjà installé : tout ce qui est dans `app/package.json` (ble-plx, expo-location, expo-sqlite, maplibre, skia, reanimated, i18next, keep-awake, haptics, speech, sharing, file-system, document-picker, task-manager, screen-orientation, view-shot, zustand, react-native-svg, expo-crypto, expo-linear-gradient, expo-build-properties, polices Inter / JetBrains Mono / Barlow Condensed, jest-expo, @testing-library/react-native). S'il te manque vraiment un paquet, contourne (code maison) ou liste-le dans « Demandes ».
7. **Qualité** avant chaque commit significatif et obligatoirement avant de finir :
   - paquets : `npx tsc --noEmit -p packages/<pkg>` · `npx eslint packages/<pkg>/src --max-warnings 0` · `npx jest -c packages/<pkg>/jest.config.js --rootDir packages/<pkg>`
   - appli : `cd app && npx tsc --noEmit && npx expo lint --max-warnings 0 && npx jest`
   - `npx prettier --check <tes fichiers>` (corrige avec `--write`)
   Zéro erreur, zéro warning.
8. **Sécurité** : aucun secret, clé ou mot de passe dans le code. Ne lis jamais `android/android.keystore` ni `keystore-password.txt`. Pas de télémétrie.
9. **Textes visibles** : jamais en dur dans les composants → i18n (`useTranslation('<namespace>')`), **FR et EN** toujours ensemble. Chiffres en chiffres tabulaires.
10. **Pas de copie de marque** : ni logo, nom, couleur orange Strava, rouge COROS, icône ou mise en page reproduite.
11. **Innovation** : si tu as une idée qui sert vraiment le pilote et qui tient dans ton périmètre, fais-la et ajoute une ligne dans `.team/IDEAS.md` (statut faite / rejetée + pourquoi).
12. Environnement : Windows 11, Git Bash disponible (utilise des chemins absolus), Node 26. Pas d'Android SDK, pas d'émulateur, pas de macOS : tu ne peux pas lancer l'appli sur un appareil. Vérifie par typecheck, lint et tests Jest.

## Fichiers `.team/` partagés
`DECISIONS.md` et `IDEAS.md` : **ajout de lignes uniquement** (en fin de fichier), pour que le lead puisse fusionner sans conflit. Ne modifie pas `PROGRESS.md`, `CONTRACTS.md`, `ARCHITECTURE.md` (lead).

## Fin de mission
Quand tes critères de fin sont tous remplis et que tout est commité, termine par un **rapport final** (ta dernière réponse) :
- Fait (avec chemins de fichiers)
- Commandes de vérification lancées et résultat (copie les dernières lignes)
- Décisions prises
- Demandes (changements hors périmètre, dépendances manquantes, questions pour le lead)
- Limites connues / reste à faire
