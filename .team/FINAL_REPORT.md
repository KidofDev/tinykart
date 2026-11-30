# Rapport final — refonte Chrono Karting / KartBox

Branche : `rebuild` (main intacte, rien poussé, aucune soumission aux stores).

## Ce qui a été fait
- **Monorepo** : `app/` (Expo SDK 58, RN 0.88, TypeScript strict, expo-router), `packages/timing-core/` (moteur pur TS), `packages/kartbox-protocol/` (codec BLE versionné + spec), `firmware/` (XIAO nRF52840 Sense + NEO-M9N, repris de la branche `kartbox`). Contrats typés dans `.team/CONTRACTS.md` et en fichiers TS.
- **Chrono** : franchissement de ligne par intersection de segments avec interpolation, secteurs, meilleur tour, tour théorique, delta prédictif projeté sur la trace de référence (contre le meilleur tour de la session ou le record personnel), détection automatique du circuit, création de circuit sur la carte ou en roulant un tour, re-chronométrage d'une session sur un circuit créé après coup.
- **Sources GPS** : KartBox BLE 25 Hz prioritaire (horodatage GPS, latence BLE neutralisée), repli automatique sur le GPS du téléphone avec secours chaud, indicateur de qualité, arrière-plan optionnel (service de premier plan Android) avec avertissement identique pour les deux sources quand il est indisponible.
- **Analyse** : liste des tours, vitesse/distance, carte colorée par vitesse, comparaison de deux tours, G et cercle d'adhérence (IMU du Sense), régularité, progression par circuit, records, coach « secteur où tu perds le plus », notes de réglages par session.
- **Partage / données** : image de partage, export CSV/GPX (GPX avec précision et type de fix, ré-import identique à 2 ms), import, offline-first, aucune télémétrie.
- **KartBox** : appairage guidé, batterie avec alerte à hystérésis, parcours de mise à jour firmware guidé (DFU OTA intégrée volontairement rejetée, cf. IDEAS).
- **Design** : design system documenté (`app/src/design/README.md`), accent et pictos propres, thème sombre/clair, chiffres tabulaires à cellule fixe, contrastes AA vérifiés par test, écran Live paysage avec fond vert/rouge progressif, haptique, FR/EN complets (vérifiés par script).
- **Qualité** : 378 tests, CI GitHub Actions (typecheck, lint, tests, vérifs statiques ; E2E Maestro Android nocturne ; build EAS sur tag ; firmware), 6 flows Maestro sur le mode simulateur, deux revues qa complètes : tous les points corrigés.
- **Publication** : `eas.json` (development / preview / production, version distante auto-incrémentée), fiches stores FR/EN, déclarations Play (localisation en arrière-plan, Data safety), `docs/privacy.md`, `docs/legal.md`, `docs/PUBLISHING.md` (commandes exactes), plan de captures depuis le simulateur.

## Idées ajoutées (détail dans `.team/IDEAS.md`)
Delta robuste à la trajectoire, delta contre le record personnel, coach de fin de session, re-chronométrage depuis une trace, flash + annonce « meilleur tour », annonces vocales par secteur, secours GPS chaud, compteur de coupures boîtier, test de contrastes en CI, rampe de vitesse vérifiée pour daltoniens, circuit de démo + simulateur déterministe.

## Limites connues
- **Builds natifs non lancés** : EAS n'est pas connecté sur ce poste, `eas build --local` ne fonctionne pas sous Windows et iOS exige macOS. Vérifié : bundles JS Hermes Android et iOS (`expo export`), `expo prebuild` et `expo-doctor` (20/20) lors de l'intégration. Premier build natif : `docs/PUBLISHING.md`.
- **E2E Maestro jamais exécuté sur appareil** : pas d'émulateur ici. Syntaxe et testID vérifiés statiquement ; première exécution réelle via `e2e-android.yml`. Points à surveiller listés dans `docs/QA.md` §5.
- **Firmware** non testé sur matériel dans cette session (compilation couverte par `firmware.yml`).
- Tous les tests de perfs (60 fps, 30 min sans fuite) sont des mesures de conception et de tests unitaires ; une passe sur appareil réel reste à faire.
- Renommer un circuit met à jour `updatedAt` : le record de référence du delta est alors ignoré (repli sûr sur le meilleur tour de la session).

## Prochaines étapes (pour toi)
1. `npx eas-cli@latest login`, puis suivre `docs/PUBLISHING.md` (import du keystore d'upload, build preview Android, test sur téléphone).
2. Pousser `rebuild` et ouvrir une PR vers `main` : la CI tourne, et le workflow E2E nocturne donne la première exécution Maestro.
3. Rouler une session réelle avec le KartBox, vérifier le delta et la qualité du signal.
4. Générer les captures (`npm run screenshots`), puis soumettre aux stores avec les commandes de `docs/PUBLISHING.md`.
