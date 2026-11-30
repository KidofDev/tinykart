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

## 7. Mission « improve » — vague 2 (qa, 2026-11-30)

Revue de `git diff rebuild..improve` (186 fichiers, 4 agents) et tests ajoutés. Bugs : `.team/BUGS.md`,
section « Mission improve — revue qa vague 2 » : **0 bloquant, 0 majeur, 16 mineurs**. Performances :
`.team/PERF.md`.

### 7.1 Nouvelles suites

| Suite | Fichier | Ce qu'elle prouve |
|---|---|---|
| Intrusion RLS (PGlite, sans Docker) | `supabase/tests/rls.test.mjs` | 41 cas : utilisateurs A et B, pour chacune des 6 tables B ne peut ni lire, ni insérer au nom de A, ni modifier, ni supprimer ; B ne peut pas déplacer sa ligne vers A ni forger le curseur serveur ; `anon` n'atteint aucune table ni fonction ; appel sans sujet refusé (`28000`) ; `sync_upsert` ignore une écriture plus ancienne ou égale ; la tombe efface traces, tours et réglages ; `delete_my_account` ne supprime que l'appelant et toutes ses lignes |
| Machine d'onboarding | `features/onboarding/__tests__/machine.qa.test.ts` | chaque étape passée avec relance de l'app entre chaque (JSON), reprise à chaque étape, « Quoi de neuf » avec et sans backend, compte jamais atteignable sans backend, chemin le plus court du flow E2E |
| AuthService | `services/auth/__tests__/auth.qa.test.ts` | 26 codes d'erreur → code UI, annulation Google/Apple silencieuse, ordre suppression → déconnexion → effacement de l'état de synchro, déconnexion sans réseau, build sans backend : service hors ligne (tout `notConfigured`), synchro désactivée, **aucun `fetch`** |
| Synchro | `services/sync/__tests__/sync.test.ts` (bloc « qa ») | Live qui démarre pendant une synchro (arrêt immédiat, pas de pull), coalescence des `syncNow`, file hors ligne puis envoi, LWW tombe/édition dans les deux sens |
| Accessibilité | `features/__tests__/a11y.targets.test.tsx` | toutes les cibles tactiles des 8 étapes d'onboarding (+ variante KartBox, écrans de permission successifs, appairage, Quoi de neuf, visite Live) et des écrans de compte (choix, formulaire e-mail, « vérifie ta boîte », bloc connecté, feuille de suppression) font ≥ 44 × 44 pt (taille + `hitSlop`) et ont un nom ; chaque étape a un titre ; progression et note de refus en région annoncée. L'audit se teste lui-même sur une cible trop petite |
| Contrastes | `design/__tests__/tokens.test.ts` (bloc qa) | flash Live (4 tons × 3 fonds, pic 0,9) : chiffres et libellés ≥ 3:1 ; toast inversé, aide (onAccent / accent), note de refus AA dans les 2 thèmes |
| Performances | `features/__tests__/perf.test.tsx` | Live : 0 commit React par image, ≤ 1 commit par instantané GPS, ≤ 1 par tour ; Sessions 200 : ≤ 10 commits (chiffres dans PERF.md) |

Tests qui montrent un bug réel : `it.failing` / `test.failing` avec « BUGS.md (qa, vague 2) » en
commentaire (fin d'onboarding non atomique, élément de synchro refusé 5 fois, effacement local
après suppression de compte, contraste du meilleur tour sous le flash). Quand le bug est corrigé,
Jest signale que le test `failing` passe : retirer `.failing`.

### 7.2 Lancer

```bash
npm run ci                                   # inclut les nouvelles suites Jest
node --test supabase/tests/rls.test.mjs      # RLS (PGlite, ~3 s) — pas encore dans `ci` (demande au lead)
cd app && PERF_REPORT=1 npx jest src/features/__tests__/perf.test.tsx   # chiffres de PERF.md
maestro test app/.maestro                    # E2E sans backend
maestro test app/.maestro --include-tags backend   # comptes, Supabase local (app/.maestro/README.md)
```

### 7.3 Accessibilité — onboarding et comptes (lecteur d'écran)

Vérifié sur l'arbre rendu (tests ci-dessus) et à la lecture du code :

- **Titres** : chaque étape commence par un `header` (diapositives, Profil, Permissions, Matériel,
  Circuit, Essai, Récap, Quoi de neuf, choix du compte) ; la visite Live a un titre par bulle.
- **Ordre** : en-tête (Retour, « Étape n sur 7 », Passer) puis contenu puis action principale en
  bas : l'ordre de lecture suit l'ordre visuel. La barre de progression graphique est masquée au
  lecteur (doublon du libellé).
- **Progression annoncée** : `onboarding-progress` est une région `polite` avec le libellé
  « Étape n sur N » ; les points des diapositives ont un libellé « Diapositive n sur 3 ».
- **Libellés** : aucune cible sans nom (audit). « Passer » a une indication (`skipHint`). Les
  choix de source sont des `radio` dans un `radiogroup` avec état `checked` et un libellé titre +
  description ; niveaux et karts sont des `togglebutton` avec état `selected`.
- **Refus** : la note est une région annoncée, avec le bouton « Ouvrir les réglages ».
- **Cibles** : toutes ≥ 44 pt (Button `sm` 36 pt + `hitSlop` 4, Chip 32 + 6, IconButton de l'aide
  36 + 4).
- **Contrastes** : couleurs nouvelles de la mission (flash Live, toast, aide) vérifiées AA / 3:1 ;
  une exception transitoire (meilleur tour sous le flash vert, 2,8:1) est consignée.
- **À vérifier sur appareil (TalkBack / VoiceOver)** : au passage d'une étape, le focus n'est pas
  déplacé vers le titre de la nouvelle étape (il reste sur le bouton pressé, qui disparaît) : seule
  l'annonce « Étape n sur N » signale le changement (mineur, BUGS.md).

### 7.4 E2E Maestro ajoutés

`onboarding.yaml` (complet sans compte, avec tour d'essai), `onboarding-permission-denied.yaml`,
`onboarding-resume.yaml` (`stopApp` puis `launchApp` sans `clearState`), `start-two-taps.yaml`,
`reduce-motion.yaml` (réglage système posé par adb avant le flow : `runScript` de Maestro ne peut
pas lancer adb), et, tag `backend` (exclu par défaut) : `account-email.yaml`,
`account-import.yaml`, `account-delete.yaml`. Les flows existants passent par le nouvel ordre
d'onboarding (`subflows/finish-onboarding.yaml` : « Commencer », « Passer » ×5, « Aller à
l'accueil »). Détails et prérequis : `app/.maestro/README.md`. Validés statiquement
(`check-testids.mjs`) : jamais exécutés sur un émulateur à ce jour.

### 7.5 Checklist manuelle complémentaire (appareil)

- [ ] Premier lancement sans compte : 7 étapes, « Passer » partout, reprise après avoir tué l'app sur chaque étape.
- [ ] Mise à jour depuis la v1 (données existantes) : « Quoi de neuf » une seule fois, jamais pour un nouvel utilisateur.
- [ ] TalkBack puis VoiceOver sur tout l'onboarding : titres, « Étape n sur N » annoncé, aucune cible muette, note de refus lue.
- [ ] « Supprimer les animations » (Android) / « Réduire les animations » (iOS) : fondus seulement (onboarding, feuilles, toasts, graphes, tracés), chrono inchangé.
- [ ] Démarrer en 2 taps maximum depuis l'ouverture (permission accordée : 1 tap).
- [ ] Supprimer une session / un circuit / un kart : disparaît, « Annuler » la fait revenir, sinon supprimée après 5 s.
- [ ] Avec compte (build avec `.env`) : inscription e-mail, lien de confirmation ouvert sur le téléphone, Google (Android release signé Play), Apple (iPhone réel), import des sessions locales animé, synchro entre 2 téléphones (session, suppression), export de mes données, suppression du compte (la ligne disparaît de Supabase, les sessions restent sur le téléphone), aucune requête réseau pendant Live.
