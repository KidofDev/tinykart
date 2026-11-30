# Qualité — Chrono Karting

Stratégie de test, commandes, couverture, résultat de la revue de code et checklist de piste. Document tenu par le rôle `qa`. Bugs ouverts : `.team/BUGS.md`.

## 1. Stratégie

| Niveau | Outil | Où | Quand |
|---|---|---|---|
| Unitaires (logique pure) | Jest + `@swc/jest` | `packages/timing-core/test`, `packages/kartbox-protocol/src/*.test.ts` | `npm run ci`, chaque PR |
| Unitaires / composants appli | jest-expo + Testing Library RN | `app/src/**/*.test.ts(x)` | `npm run ci` |
| Intégration sans React ni natif | Jest, SQLite `node:sqlite` en mémoire, minuteurs simulés | `app/src/features/__tests__/integration.test.ts`, `qa.pipeline.test.ts`, `app/src/stores/__tests__/qa.bridge.test.ts` | `npm run ci` |
| Cohérence statique | scripts Node sans dépendance | `app/.maestro/check-testids.mjs`, `scripts/check-i18n.mjs` | à ajouter à `ci.yml` (demande au lead) |
| Bout en bout | Maestro sur émulateur Android | `app/.maestro/*.yaml` | nocturne `.github/workflows/e2e-android.yml` |
| Piste | humain + téléphone (+ KartBox) | checklist §6 | avant chaque version store |

Principes : le moteur de chrono est testé sur des traces déterministes (simulateur `simulateSession`, fixtures 1 Hz et 25 Hz) ; la chaîne complète GPS → hub → moteur → base est rejouée sans appareil ; l'E2E passe par le simulateur intégré (lien profond `chronokart://simulator?autostart=1&speed=4`), seul moyen d'avoir des tours sur un émulateur.

## 2. Lancer chaque suite

```bash
# tout (format, types, lint, tests de tous les paquets)
npm run ci

# paquets
npx jest -c packages/timing-core/jest.config.js --rootDir packages/timing-core
npx jest -c packages/kartbox-protocol/jest.config.js --rootDir packages/kartbox-protocol

# appli
cd app && npx tsc --noEmit && npx expo lint --max-warnings 0 && npx jest
cd app && npx jest src/features/__tests__/qa.pipeline.test.ts     # scénarios qa seuls

# cohérence statique (racine du dépôt)
node app/.maestro/check-testids.mjs
node scripts/check-i18n.mjs            # --json pour la liste des clés dynamiques non vérifiées

# E2E (appareil/émulateur + build autonome), détails dans app/.maestro/README.md
maestro test app/.maestro
maestro test app/.maestro/screenshots.yaml -e LANG=fr-FR -e PLATFORM=android
```

Cibles npm proposées (package.json racine = lead) :

```json
"test:static": "node app/.maestro/check-testids.mjs && node scripts/check-i18n.mjs",
"test:e2e": "maestro test app/.maestro",
"screenshots": "maestro test app/.maestro/screenshots.yaml"
```

et `npm run test:static` dans le job `ci.yml`.

## 3. Couverture actuelle (2026-11-29)

Résultats : appli 207 tests (18 suites) verts, timing-core 72 (+2 ignorés), kartbox-protocol 34. Pas de mesure de couverture en lignes (non demandée en CI) ; couverture fonctionnelle :

| Domaine | Couvert par | Non couvert |
|---|---|---|
| Moteur : franchissements, secteurs, delta prédictif, théorique, régularité, horloge iTOW | timing-core `engine/analysis/geometry` | — |
| Protocole BLE v0/v1, vecteurs partagés firmware | kartbox-protocol `codec.test.ts` | test firmware PC (`firmware/test`) non lancé sur Windows |
| Hub : repli KartBox → téléphone, continuité d'horloge, relecture | `LocationHub/ReplayGpsProvider/PhoneGpsProvider/KartBoxGpsProvider.test.ts` | vrai `expo-location`, vrai BLE |
| Contrôleur Live : détection, apprentissage d'un circuit, sauvegarde | `liveSession.test.ts`, `integration.test.ts` | — |
| **Chaîne complète 25 Hz** : relecture ×4 → hub réel → moteur réel → SQLite ; mêmes tours que le moteur seul, toutes les positions stockées, écritures groupées (~1/s), aucun minuteur restant après l'arrêt | `qa.pipeline.test.ts` | — |
| **30 min à 25 Hz** (45 000 positions) : stockage complet, coût linéaire, abonnements libérés ; 30 min immobile au stand : tampon borné | `qa.pipeline.test.ts` | mémoire native réelle (à vérifier au profileur, §6) |
| **Pont React** : ≤ ~10 mises à jour/s quelle que soit la cadence GPS | `qa.bridge.test.ts` | — |
| Exports CSV/GPX/VBO/JSON, imports, sauvegarde globale | `export.test.ts` ; **CSV et GPX valides et ré-importés avec les mêmes tours** (`qa.pipeline.test.ts`) | GPX : écart ≤ 25 ms toléré (BUGS.md) |
| Écrans (rendu, i18n FR/EN, résumé) | `screens.test.tsx`, `i18n.test.ts` | interactions carte, feuille de partage → E2E |
| Parcours utilisateur | Maestro (6 flows) | appairage KartBox réel, écran verrouillé |

## 4. Résultat de la revue de code

Revue de l'état intégré (design, timing, hardware, app, release). Détail et repro dans `.team/BUGS.md`. **0 bloquant, 5 majeurs, 14 mineurs.**

Majeurs :
1. Réglage « Continuer écran éteint » ignoré : la localisation en arrière-plan s'active dès que l'OS l'autorise (contredit la politique de confidentialité et la déclaration Play).
2. Live : un échec à l'arrêt bloque le pilote sur l'écran Live (pas de gestion d'erreur).
3. Éditeur de circuit sans fond de carte : lignes dégénérées (quelques centimètres).
4. Source KartBox sur Android : aucun service de premier plan, chrono écran verrouillé non garanti.
5. Vidéo de déclaration « localisation en arrière-plan » prévue en mode simulateur, qui n'utilise pas la localisation.

Points vérifiés et conformes :
- **Perf Live** : le chrono à 60 fps passe par une shared value Reanimated (`useRunningClock` + `TextInput` animé), sans `setState` par position ni par frame ; l'écran Live se re-rend via le store zustand limité à ~10 Hz (testé) ; flash et retours par événements de tour seulement.
- **Écriture en base groupée** : une transaction par seconde (`flushEveryMs` 1000) et à l'arrêt, jamais par position (testé : ~100 positions par écriture à ×4).
- **Fuites** : contrôleur Live, hub, fournisseurs téléphone/relecture et client BLE se désabonnent tous à l'arrêt (testé : 0 minuteur et 0 écouteur après `stop()`) ; `BackHandler` et orientation restaurés au démontage ; `watchPositionAsync` retiré par `sub.remove()`. Deux cas limites signalés (scan BLE démonté pendant la demande de permission, écouteur de tâche si le service refuse de démarrer).
- **Permissions** : écran d'explication avant chaque demande système (localisation au premier lancement et au premier « Démarrer », Bluetooth, arrière-plan) ; arrière-plan seulement sur option. Exception : reconnexion auto au lancement (mineur).
- **i18n** : 9 espaces de noms, 504 clés, FR = EN (clés et variables), toutes les clés littérales du code existent, aucune chaîne JSX en dur (`check-i18n.mjs` OK). Restent des nombres formatés avec `toFixed` (point décimal en français) et la langue par défaut des appareils non francophones.
- **Accessibilité** : libellés présents sur boutons, métriques et graphes ; cibles ≥ 44 pt sauf options de `Segmented` (40 pt) ; contrastes tenus par les jetons du design (tests `tokens.test.ts`).
- **Sécurité / vie privée** : aucun secret ni clé dans le dépôt, aucune requête réseau hors tuiles de carte OpenFreeMap (HTTPS, sans clé) ; pas de télémétrie ; `allowBackup: false` ; ATS strict.
- **Promesses store / confidentialité** : delta prédictif, secteurs, théorique, flash/vibration/voix, paysage écran allumé, appui long, bascule KartBox → téléphone, détection et création de circuit (carte ou en roulant), progression, résumé, comparaison, réglages, partage, exports CSV/GPX/JSON, simulateur, FR/EN, sombre/clair : tous présents. Écarts : arrière-plan (majeurs 1 et 4).

## 5. E2E Maestro

Voir `app/.maestro/README.md`. Six flows (onboarding refus/acceptation, création de circuit, session simulée, analyse/comparaison, export CSV/GPX, captures FR/EN). Maestro et l'émulateur ne tournent pas sur la machine de développement (Windows, sans SDK Android) : la syntaxe et les `testID` sont validés par `check-testids.mjs` ; la première exécution réelle aura lieu dans le workflow nocturne. Points à surveiller lors de ce premier passage : les appuis relatifs sur la carte de l'éditeur, les identifiants des boîtes de permission Android (`com.android.permissioncontroller`), et la feuille de partage (repérée par le nom du fichier).

## 6. Checklist manuelle sur piste (appareil réel)

À faire avant chaque version store, build `preview` installé, batterie > 50 %.

Avant de rouler
- [ ] Premier lancement : présentation, choix de source, explication **avant** chaque demande système ; refuser puis accepter depuis l'accueil fonctionne.
- [ ] Simulateur ×4 : tours, delta, résumé, détail, comparaison, partage (image correcte dans WhatsApp/Photos), exports CSV et GPX ouverts dans une autre appli.
- [ ] KartBox : appairage, batterie, 25 Hz affiché, choix des constellations, reconnexion après extinction/rallumage du boîtier.

Sur la piste (téléphone seul, puis KartBox)
- [ ] Circuit inconnu : « roule un tour pour le créer », secteurs en direct dès le 2e tour, circuit enregistré avec le bon nom.
- [ ] Circuit connu : détecté automatiquement au premier point GPS.
- [ ] Chaque passage de ligne : flash, vibration, annonce vocale dans l'oreillette (casque mis), temps cohérent avec le chrono officiel du circuit (écart attendu ≤ 0,1 s en KartBox, ≤ 0,5 s téléphone).
- [ ] Delta lisible en plein soleil, gants mis ; vert quand on gagne, rouge quand on perd.
- [ ] Appui court sur Terminer : rien ne s'arrête (rappel affiché) ; appui long 1,2 s : résumé.
- [ ] KartBox débranché en roulant : bascule sur le téléphone (bandeau), retour au boîtier quand il revient, tours non perdus.
- [ ] Écran verrouillé 2 tours avec « Continuer écran éteint » **activé** : tours comptés, notification visible (Android). Option **désactivée** : pas de localisation en arrière-plan (voir BUGS.md, majeur 1).
- [ ] Session de 30 min : appli fluide jusqu'au bout, température et batterie raisonnables, aucune perte de positions (nombre de points de l'export ≈ durée × fréquence).

Après
- [ ] Résumé : meilleur tour = meilleur tour du chrono officiel, théorique ≤ meilleur tour, secteur où l'on perd plausible.
- [ ] Détail : carte colorée sur le bon tracé, graphe vitesse cohérent (vitesse max réaliste), comparaison de deux tours.
- [ ] Réglages → Tout effacer : plus rien, l'onboarding n'est pas refait.
