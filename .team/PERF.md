# Performances — avant (`rebuild`) / après (`improve`)

Mesures qa du 2026-11-30 (vague 2). Pas d'appareil : ce qui suit est mesuré dans le simulateur
Jest (React Profiler + horloge d'images du mock Reanimated) et sur le bundle Hermes. Le protocole
sur appareil est en fin de document, pour le propriétaire.

Méthode « avant » : les mêmes sondes lancées sur les sources de `rebuild`
(`git checkout rebuild -- app` dans le worktree qa, fichiers ajoutés par `improve` retirés, puis
restauration), même machine, même `node_modules`.

## 1. Écran Live (`app/src/features/__tests__/perf.test.tsx`)

`PERF_REPORT=1 npx jest src/features/__tests__/perf.test.tsx` (dans `app/`). Live monté avec un
contrôleur factice, chrono lancé, 60 images/s simulées (`advanceFrames`).

| Mesure (par seconde) | rebuild | improve | Seuil du test |
|---|---|---|---|
| Commits React, chrono seul (60 images) | **0** | **0** | = 0 |
| Commits React, GPS à 25 Hz (25 instantanés) | 25 | 25 | ≤ 25 |
| Temps de rendu React cumulé, GPS 25 Hz (Jest, 3 essais) | 75 – 383 ms | 86 – 408 ms | — (bruit Jest) |
| Commits React pour un tour (flash, barre de delta, haptique, voix) | 1 | 1 | ≤ 1 |

- **Aucun travail sur le thread JS par image** : le chrono avance par `useFrameCallback` sur une
  SharedValue (`features/live/useRunningClock.ts`) ; 0 commit pendant 60 images, avant comme après.
- Le flash de tour (`features/live/LapFlash.tsx`) et la barre de delta n'écrivent que des
  SharedValue : le passage de ligne ne coûte pas plus de rendu qu'avant (1 commit, venant de
  l'instantané de tour, comme dans `rebuild`).
- Le temps de rendu par seconde à 25 Hz est du même ordre (l'écart est dans le bruit de Jest :
  même branche, 86 puis 151 ms d'un essai à l'autre). Pas de régression mesurable.
- Synchro jamais pendant Live : vérifié par `services/sync/__tests__/sync.test.ts` (aucun
  `push`/`pull` quand Live tourne, arrêt immédiat si Live démarre pendant une synchro).

## 2. Liste Sessions, 200 sessions (même fichier)

| Mesure (premier rendu, Jest) | rebuild | improve |
|---|---|---|
| Commits React | 2 | 4 |
| Temps de rendu React (Profiler, 2 essais) | 445 – 459 ms | 839 – 859 ms |
| Cartes montées | 200 | 200 |

**Régression ≈ ×1,9** : la liste n'est pas virtualisée (ni avant ni après, `ScrollView` +
`map`), et chaque carte a gagné un `FadeInItem` (animation d'entrée échelonnée) et un
`PressableScale`. Les 2 commits de plus viennent du squelette puis de l'état chargé. Sur un
Android milieu de gamme, compter environ 3 à 5 fois les chiffres Jest (ordre de grandeur, à
mesurer) : l'ouverture de l'onglet avec 200 sessions risque de dépasser 1 s. Bug mineur
consigné dans `BUGS.md` (FlatList + animation des ~10 premières cartes seulement).

## 3. Bundle Hermes Android (`npx expo export --platform android`)

| | rebuild | improve | Écart |
|---|---|---|---|
| `entry-*.hbc` | 5 839 661 o (5,57 Mo) | 7 306 701 o (6,97 Mo) | **+1 467 040 o (+25 %)** |
| Dossier exporté (bundle + 37 assets) | 8 538 186 o | 10 005 226 o | +1,47 Mo |

Contributeurs probables (non désagrégés, pas de carte de source exportée) : `@supabase/supabase-js`
complet (auth, postgrest, mais aussi realtime, storage et functions inutilisés), `fflate`, les
écrans de compte, l'onboarding (8 étapes, illustrations animées), la couche motion. Les modules
natifs Google / Apple sont importés dynamiquement mais restent dans le bundle Hermes (Metro ne
découpe pas en morceaux sur natif). Pistes : importer `@supabase/auth-js` + `@supabase/postgrest-js`
au lieu du client complet ; vérifier avec `npx expo export --platform android --source-maps` puis
`npx source-map-explorer`.

Impact : +1,5 Mo sur l'APK/AAB (avant compression du store) et un démarrage à froid un peu plus
long (Hermes charge le bytecode par mmap : coût faible, à mesurer sur appareil, §5).

## 4. Ce qui n'a pas pu être mesuré ici

- Images par seconde réelles (UI et JS) sur l'écran Live, l'onboarding (parallaxe), les
  graphes Skia qui se dessinent, les feuilles et toasts : il faut un appareil.
- Démarrage à froid, mémoire, batterie pendant 30 min de Live.

## 5. Protocole sur appareil (propriétaire)

Appareil cible : Android milieu de gamme (ex. Pixel 6a / Galaxy A54, 60 Hz), build **release**
(`eas build --profile preview`), mode avion sauf pour les tests de synchro, luminosité fixe.

1. **Sonde d'images** : `design/motion/fpsProbe.ts` (`useFpsProbe`, ne part pas en production) ;
   la monter derrière `__DEV__` dans Live et dans l'onboarding, ou utiliser l'overlay
   « Profile GPU rendering » d'Android (Options pour les développeurs → barres).
2. **Live** : `chronokart://simulator?autostart=1&speed=4` (lien profond), 3 minutes. Relever le
   rapport de la sonde (`formatFrameReport`) : objectif UI ≥ 58 fps, < 1 % d'images manquées,
   aucune image > 50 ms au passage de ligne (flash). Comparer avec la même mesure sur un build
   `rebuild` (le chrono doit être identique : 0 commit React par image).
3. **Onboarding** : glisser les 3 diapositives (parallaxe), passer les 7 étapes ; puis refaire
   avec « Supprimer les animations » (Accessibilité) : aucun saut, fondus seulement.
4. **Sessions** : créer 200 sessions (import d'une sauvegarde de test via Réglages → Importer),
   ouvrir l'onglet Sessions à froid ; chronométrer jusqu'à la dernière carte affichable
   (`adb shell am start -W` pour l'activité, puis capture vidéo à 60 i/s). Objectif < 500 ms.
5. **Démarrage à froid** : `adb shell am force-stop io.github.kidofdev.chronokart` puis
   `adb shell am start -W -n io.github.kidofdev.chronokart/.MainActivity` ×10, médiane de
   `TotalTime`, `rebuild` contre `improve`.
6. **Batterie** : 30 min de Live simulé écran allumé, `adb shell dumpsys batterystats --reset`
   avant, `dumpsys batterystats io.github.kidofdev.chronokart` après ; même chose avec un compte
   connecté (la synchro doit rester à zéro réseau pendant Live).
7. Reporter les chiffres dans ce fichier (tableau « appareil »).

## Mesure D5 (redesign « Cockpit », dev, 2026-12-01)

Mêmes sondes que ci-dessus (`PERF_REPORT=1 npx jest src/features/__tests__/perf.test.tsx`, dans `app/`), après D1-D5.

| Mesure | improve (ci-dessus) | redesign |
|---|---|---|
| Live : commits React, chrono seul (60 images) | 0 | **0** |
| Live : commits React, GPS à 25 Hz | 25 | **25** |
| Live : rendu React cumulé, GPS à 25 Hz (Jest) | 86 – 408 ms (bruit) | **87 – 129 ms** (3 essais) ; 112 – 129 avant mémoïsation de la jauge, 87 après |
| Live : commits pour un tour (flash, jauge, haptique, voix) | 1 | **1** |
| Sessions, 200 cartes : commits / rendu | 4 / 839 – 859 ms | **4 / 525 – 566 ms** (carte plus légère) |

- La jauge d'écart (24 vues) ne coûte aucun commit supplémentaire : elle est mémoïsée et reçoit un delta quantifié au pas de 50 ms, donc
  les mises à jour GPS intermédiaires ne la redessinent pas (la règle « au plus 10 Hz » du guide est tenue par construction).
- Le « jumeau blanc » des chiffres colorés sous flash n'écrit qu'une SharedValue (opacité) : 0 commit en plus (le test « 1 commit par tour » reste vert).
- **Limite** : pas d'appareil, donc pas de mesure des 60 fps réels. `design/motion/fpsProbe.ts` s'appuie sur le thread UI de Reanimated
  (`useFrameCallback`) ; dans la preview web, Reanimated tourne sur le thread principal, une mesure y serait celle d'Edge en rendu logiciel
  et non celle d'un téléphone. Protocole sur appareil (déjà décrit plus haut) : monter `useFpsProbe` derrière `__DEV__` sur Live (simulateur ×4) et sur
  Sessions (200 sessions), lire `formatFrameReport`.
