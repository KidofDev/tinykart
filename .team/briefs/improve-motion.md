# Brief — agent `motion` (système d'animations et micro-interactions)

Worktree `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-motion`, branche `improve-motion`.
Lis d'abord `improve-common.md` puis `_common.md`.

## Périmètre
`app/src/design/**` (dont `design/motion/`), `app/src/features/live/**`, `app/src/features/charts/**`
et `app/src/features/map/**`.
**Interdit** : les écrans des autres agents. Tu animes l'app *par* les composants du design
system (Button, Card, ListItem, ActivityCard, Sheet, EmptyState, Metric…) et par les composants
motion, que les agents ux, onboarding et auth placent eux-mêmes dans leurs écrans.

## Déjà fait par le lead
`app/src/design/motion/index.tsx` définit l'**API publique figée** :
- `useMotion()` et `motionDurations` ;
- `PressableScale`, `FadeInItem({ index })`, `AnimatedNumber({ value, format, variant })` et
  `Skeleton({ width, height, radius })` ;
- `ToastProvider`, `useToast().show({ message, action, tone, durationMs })`.

Les implémentations sont minimales : remplace-les. Garde les noms et les props (tu peux ajouter des
props optionnelles). Les autres agents les utilisent déjà.

## Avant d'utiliser une API
Vérifie dans les types installés de `react-native-reanimated` (4.7) et
`react-native-gesture-handler` (3.3) ce qui existe et ce qui est stable. Les transitions
d'éléments partagés (`sharedTransitionTag`) sont-elles stables en 4.7 sur la New Architecture ?
Si elles ne le sont pas, ne les utilise pas : fais une transition carte → détail sobre et note la
décision. Lis aussi `app/src/design/__tests__/mocks/reanimated.tsx`, le mock utilisé par tous les
tests : complète-le si tu utilises une API qu'il ne couvre pas.

## À livrer
1. **Système de motion** (`design/motion/`) :
   - Jetons de durée : rapide 150 ms, standard 250 ms, emphase 400 ms. Concilie-les avec les
     `durations` existants de `tokens.ts` sans casser les usages.
   - Courbes nommées (`standard`, `decelerate`, `accelerate`) et ressorts nommés (`gentle`,
     `snappy`, `bouncy-sobre`).
   - Composants `PressableScale`, `FadeInItem` (entrée en cascade, décalage plafonné), `AnimatedNumber`
     (défilement jusqu'à la valeur, chiffres tabulaires), `Skeleton` (shimmer sur le thread UI),
     `SheetTransition` (pour `Sheet`) et `Toast` (glisse depuis le bas, se ferme par glissement,
     action « Annuler », haptique légère, live region).
   - `README.md` du dossier : quand utiliser quoi, exemples, règles. Une section dans
     `design/README.md` y renvoie.
2. **Réduire les animations** : `useReducedMotion` partout. Mouvement, échelle, parallaxe et
   ondes deviennent des fondus simples, ou rien. Teste-le.
3. **Intégration par le design system** : boutons et cartes qui réagissent à l'appui
   (`PressableScale` dans `Button`, `Card` pressable, `ListItem`), `Sheet` avec `SheetTransition`,
   `EmptyState` qui apparaît en fondu, `Metric` qui peut défiler.
4. **Live** (`features/live/`) — règle absolue : **le chrono n'est jamais retardé ni brouillé**,
   tout est sur le thread UI et rien ne tourne sur le thread JS en piste.
   - **Franchissement de ligne** : flash plein écran **vert si plus rapide que la référence, rouge
     si plus lent**, violet pour un meilleur tour, avec l'haptique associée. Le flash est bref et
     reste derrière les chiffres, ou assez transparent pour qu'ils restent lisibles. Il remplace le
     flash accent actuel ; garde `flashHoldMs`.
   - **Nouveau meilleur tour** : célébration courte et sobre (pulsation du « Meilleur », liseré
     violet), sans confettis.
   - **Barre de delta** qui glisse en continu (interpolation sur le thread UI).
   - Intègre l'aide « maintiens pour arrêter » que l'agent ux fournit (`features/common/Tip.tsx`),
     ou fais une version locale si elle n'est pas encore fusionnée.
5. **Carte et graphes** :
   - Le tracé du circuit se dessine à l'ouverture d'une session (Skia `Path` avec `end` animé sur
     `TrackMap` en mode SVG et sur les graphes `Charts.tsx`).
   - Changement de tour animé (fondu croisé).
6. **Tirer pour rafraîchir personnalisé** : composant `PullToRefresh` (ou `RefreshIndicator`)
   dans `design/motion`, avec un indicateur original (petit chrono qui tourne).
7. **Mesure de performance** : écris un utilitaire de dev `design/motion/fpsProbe.ts` (frame
   callback, compte les images manquées) que qa utilisera pour `.team/PERF.md`. Aucune animation ne
   tourne sur le thread JS dans l'écran Live.
8. Tests Jest : Reduce Motion (les fondus remplacent le mouvement), AnimatedNumber (valeur finale
   exacte et accessible), Toast (action « Annuler », fermeture automatique, live region), flash Live
   (vert/rouge/violet selon l'événement), Skeleton masqué au lecteur d'écran.

## Critères de fin
API publique inchangée, README motion écrit, Live conforme aux règles, Reduce Motion respecté et
testé, qualité verte. Les tests existants du design system restent verts : si un test casse parce
qu'un composant s'anime, adapte le test sans affaiblir ce qu'il vérifie.
