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

## 3. Couverture actuelle (revue finale, 2026-11-30)

Résultats : appli 260 tests (24 suites) verts, timing-core 80 (+2 ignorés), kartbox-protocol 34 ; `npm run ci` vert. Pas de mesure de couverture en lignes (non demandée en CI) ; couverture fonctionnelle :

| Domaine | Couvert par | Non couvert |
|---|---|---|
| Moteur : franchissements, secteurs, delta prédictif, théorique, régularité, horloge iTOW | timing-core `engine/analysis/geometry` | — |
| Protocole BLE v0/v1, vecteurs partagés firmware | kartbox-protocol `codec.test.ts` | test firmware PC (`firmware/test`) non lancé sur Windows |
| Hub : repli KartBox → téléphone, continuité d'horloge, relecture ; arrière-plan seulement sur option (téléphone et keep-alive KartBox) | `LocationHub/ReplayGpsProvider/PhoneGpsProvider/KartBoxGpsProvider/backgroundLocation/expoLocationApi.test.ts` | vrai `expo-location`, vrai BLE, service de premier plan réel |
| Contrôleur Live : détection, apprentissage d'un circuit, sauvegarde, échec d'écriture puis reprise, delta contre le record | `liveSession.test.ts`, `integration.test.ts`, `wave3.test.ts`, timing-core `reference.test.ts` | — |
| **Chaîne complète 25 Hz** : relecture ×4 → hub réel → moteur réel → SQLite ; mêmes tours que le moteur seul, toutes les positions stockées, écritures groupées (~1/s), aucun minuteur restant après l'arrêt | `qa.pipeline.test.ts` | — |
| **30 min à 25 Hz** (45 000 positions) : stockage complet, coût linéaire, abonnements libérés ; 30 min immobile au stand : tampon borné | `qa.pipeline.test.ts` | mémoire native réelle (à vérifier au profileur, §6) |
| **Pont React** : ≤ ~10 mises à jour/s quelle que soit la cadence GPS | `qa.bridge.test.ts` | — |
| Exports CSV/GPX/VBO/JSON, imports, sauvegarde globale | `export.test.ts` ; **CSV et GPX valides et ré-importés avec les mêmes tours à 2 ms près** (`qa.pipeline.test.ts`) | — |
| Écrans (rendu, i18n FR/EN, résumé) | `screens.test.tsx`, `i18n.test.ts` | interactions carte, feuille de partage → E2E |
| Parcours utilisateur | Maestro (6 flows) | appairage KartBox réel, écran verrouillé |

## 4. Résultat de la revue de code

### Revue finale (2026-11-30, commit 6fca343)

**Verdict : 0 bloquant, 1 majeur, 5 mineurs relevés — tous corrigés depuis (release : déclaration Play ; lead : Live, GPS téléphone, record de référence ; commits 6c47a5b, 38ab92b, 98f5f08). Aucun point ouvert.** Les 27 bugs de la première revue sont corrigés ; chaque correctif a été relu (et testé quand c'était possible : ré-import GPX resserré à 2 ms, flows Maestro passés sur les nouveaux testID). Détail dans `.team/BUGS.md`, section « Revue finale ».

- Majeur restant (release) : la déclaration Play « localisation en arrière-plan » ne mentionne pas le keep-alive du KartBox sur Android (localisation basse précision lancée pour porter le service de premier plan). À déclarer avant l'envoi, ou passer à un service `connectedDevice`. Pas bloquant pour le code, mais à régler avant de soumettre la fiche Android.
- Mineurs : priorité du bandeau « arrière-plan indisponible », « Retour » après échec de démarrage qui peut annuler une session en cours (cas du lien profond), « Quitter sans enregistrer » sans confirmation, absence d'avertissement côté GPS téléphone quand la permission « Toujours » manque, référence « record » chargée en entier et possiblement d'une ancienne géométrie de circuit.
- Cohérence promesses ↔ code : la localisation en arrière-plan n'est plus utilisée que si « Continuer écran éteint » est activé **et** la permission accordée, uniquement pendant une session (hub → fournisseurs, arrêt à `stop()`) : conforme à `docs/privacy.md` et aux fiches. Les seules requêtes réseau restent les tuiles de carte ; aucun secret, aucune télémétrie.
- Perf / fuites sur le nouveau code : chrono toujours sur shared value, store Live ≤ ~10 Hz, écritures groupées avec reprise après échec, contrôleur d'arrière-plan sérialisé et libéré à l'arrêt, scan BLE annulé au démontage ; `check-i18n` (527 clés FR = EN) et `check-testids` OK.

### Première revue (2026-11-29, commit 34884c5)

0 bloquant, 5 majeurs, 14 mineurs (plus 8 points de design ajoutés par l'équipe), tous corrigés depuis : réglage arrière-plan ignoré, arrêt Live sans gestion d'erreur, éditeur sans fond, KartBox Android sans service de premier plan, vidéo Play en simulateur ; testID manquants, nombres non localisés, GPX sans hAcc, etc.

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
- [ ] Écran verrouillé 2 tours avec « Continuer écran éteint » **activé** et permission « Toujours » : tours comptés, notification visible (Android), en GPS téléphone **et** avec le KartBox. Option **désactivée** : aucune notification, aucune localisation en arrière-plan (icône de localisation absente écran verrouillé).
- [ ] Option activée **sans** permission « Toujours » : bandeau d'avertissement en Live avec le KartBox (et vérifier ce qu'affiche le GPS téléphone, BUGS.md).
- [ ] Delta « vs record » (réglage par défaut) : sur un circuit déjà roulé, le delta part du record dès le premier tour ; libellé de référence affiché sous le delta.
- [ ] Couper le réseau / remplir le stockage puis terminer : message d'erreur, « Réessayer » enregistre bien la session.
- [ ] Session de 30 min : appli fluide jusqu'au bout, température et batterie raisonnables, aucune perte de positions (nombre de points de l'export ≈ durée × fréquence).

Après
- [ ] Résumé : meilleur tour = meilleur tour du chrono officiel, théorique ≤ meilleur tour, secteur où l'on perd plausible.
- [ ] Détail : carte colorée sur le bon tracé, graphe vitesse cohérent (vitesse max réaliste), comparaison de deux tours.
- [ ] Réglages → Tout effacer : plus rien, l'onboarding n'est pas refait.
