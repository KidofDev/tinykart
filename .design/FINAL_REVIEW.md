# Revue finale — mission « redesign » (phase 7, Definition of Done)

Date : 2026-12-01. Auteur : architect. Branche `redesign` (HEAD `3ec1e9c`), CI verte : 611 tests app, 34 protocole, 80 timing-core, 41 RLS, format, lint, typecheck.
Lu : MISSION.md, `.team/PROGRESS.md`, `.team/DECISIONS.md`, `.design/DIRECTION.md`, `.design/REVIEW.md`, `.design/after/COMPARE.md`, `.team/PERF.md`.
Images vues (avant / maquette / après) : S07 plus rapide (sombre), S05 accueil (sombre), S09 détail (sombre), S14 recherche (clair), S16 réglages (sombre), S01 présentation 1 (clair).

## Verdict

**À COMPLÉTER (court).** La refonte est livrée dans le code et la logique est intacte. Avant de clore, il reste 5 petites corrections de présentation (§4.1)
et le rapport final `.design/REPORT.md`. Une fois ces points faits, la mission
peut être déclarée **terminée avec des limites documentées** : Figma partiel, pas de Code Connect, 60 fps non mesurés, captures des stores absentes.
Aucune de ces limites ne peut être levée dans cet environnement (plan Figma, absence d'appareil). Elles ne bloquent pas l'intégration.

## 1. Logique non touchée (règle 3) — vérifié

`git diff improve..redesign` : **aucun changement** dans `packages/` (timing-core, protocole), `supabase/`, `app/src/services`, `app/src/data`, `app/src/stores`.
Fichiers de `features/` proches de la logique, relus un par un :
- `live/LiveScreen.tsx` : +2 props d'affichage (`flash`, `flashPeak`) passées à `LiveDisplay`. Le chrono, l'annonceur et l'haptique ne changent pas.
- `auth/AuthPanel.tsx` : variante du bouton e-mail. `auth/ImportFlow.tsx` : mise en page, et la barre de progression devient une `SegmentedGauge`. Aucun appel de synchro ou d'auth modifié.
- `map/TrackMap.tsx` : couleur du liseré des repères. `charts/colorRuns.ts` : découpage des couleurs de courbe (présentation, testé).
- `LIVE_DEADBAND_MS` (25 ms) n'existe que dans `design/components/LiveDisplay.tsx` : il neutralise l'affichage (fond, étiquette, jauge). La voix et l'haptique passent par `announcer.lapTone`, qui n'a pas changé.
- Flows Maestro : adaptés à la navigation (export dans la feuille d'actions, carte dans la vue « Carte »), mêmes assertions. `ux.screens.test.tsx` : même chose, plus une assertion (`session-delete`).
- `app.json` : couleurs de fond et de splash seulement.

## 2. Décision : virgule décimale (écart n° 1 de COMPARE.md)

**On garde le point pour tous les temps chronométriques** : tour, delta, secteur, théorique, record, horloge Live. Ce choix vaut en français comme en anglais.
On ne formate pas ces temps selon la locale, ni dans `@chrono/timing-core` ni dans `design/format.ts`. **Rien à faire dans l'app.**
- C'est la notation du chronométrage en sport automobile, y compris en France : feuilles de temps FFSA/FIA, écrans de chronométrage des circuits de karting, RaceChrono. Un pilote lit « 42.318 ». C'est une notation de temps, pas un nombre décimal.
- On garde un seul format partout : Live, listes, CSV, image de partage. Le contrat timing-core, les tests et les flows Maestro reposent déjà sur le point. Un formatage par locale ajouterait un paramètre aux worklets du thread UI sans aucun gain de lisibilité.
- Les grandeurs qui ne sont pas des temps restent localisées, comme aujourd'hui (`formatLocaleNumber`) : « 96,4 km/h », « 1,04 km ». Les lecteurs d'écran ont déjà une forme parlée (`spokenNumber`).
- **Ce sont les maquettes qui ont tort**, pas l'app. La règle est écrite dans DIRECTION.md (amendement « Notation des temps »). Corriger les maquettes vient **plus tard** et reste facultatif : il suffit de remplacer la virgule dans les temps de `screens-*.mjs` / `lib.mjs`, puis de regénérer les PNG. Le README de COMPARE renvoie à cette décision.

## 3. Definition of Done — état case par case

| Case | État | Détail |
|---|---|---|
| RESEARCH.md sourcé et crédité, collection Mobbin | **Partiel** | RESEARCH.md : références avec lien, auteur et ce qu'on en retient, plus 10 principes. **Collection Mobbin non créée** : Mobbin exige un plan payant (DECISIONS 2026-11-30). Remplacé par Muzli (une séance) et des pages publiques. |
| Direction choisie et justifiée | **Fait** | `.design/DIRECTION.md` : A « Cockpit », grille des 5 critères, ajustements, amendements datés. |
| Design system Figma complet | **Partiel** | Dans Figma : 150 variables (clair et sombre en **2 collections**, car le plan Starter n'autorise qu'un mode), 12 styles de texte, 38 icônes, Bouton / Badge / Jauge segmentée. **Pas dans Figma** : les autres composants, l'icône d'app, la page Guide. Le quota MCP du plan Starter a coupé `use_figma`, écritures comprises. La version complète est en HTML (`.design/system/`, `GUIDE.md`). Les appels restants sont prêts dans `.design/figma-replay/*.js`. La variable `live/flash/faster` du fichier Figma vaut encore `#138A4E` au lieu de `#0F7F46`. |
| Maquettes clair/sombre, prototypes, specs de mouvement | **Partiel** (complet hors Figma) | 191 PNG (`.design/mockups/png`), prototype cliquable des 4 parcours (`mockups/index.html`), `motion.html`, partage, stores FR/EN en 16 frames. Le Live n'existe qu'en sombre, ce qui est voulu (DIRECTION §3.4). Rien de tout cela n'est dans Figma (même quota). |
| Revue des maquettes validée par architect | **Fait** | REVIEW.md, passes 1 et 2, puis validation architect. N1 et N2 tranchés, N6 appliqué (`77e04c9`). |
| Tokens, composants, écrans implémentés ; Code Connect | **Partiel** | Jetons, composants et écrans faits (D1 à D5, C9 à C12). Les jetons ont pour source le code (`tokens.ts`), poussés vers Figma, et non l'inverse (`get_variable_defs`), par décision liée au quota. **Code Connect impossible** : la fonction est réservée aux plans Organization / Enterprise. S14 (KartBox), S15, S17 et S20 n'ont que la conformité de jetons et de composants ; les états de S14 (ondes, trouvé, connecté) ne sont pas redessinés. |
| Captures avant/après, écarts corrigés | **Partiel** | 146 captures avant, série complète après, planches `COMPARE*.html`. Écarts D5 corrigés. Restent 5 écarts « maintenant » (§4.1), constatés dans cette revue. |
| Tests, typecheck, lint ; 60 fps ; Réduire les animations | **Partiel** | CI verte. **60 fps non mesurés** faute d'appareil. Les indicateurs Jest tiennent : 0 commit React par image de chrono, 25 commits à 25 Hz, 1 commit par tour, 200 cartes rendues en 525-566 ms (contre 839-859 avant). Protocole sur appareil : PERF.md §5. « Réduire les animations » est en place (`useMotion().reduced`, tests, flow `reduce-motion.yaml`), mais n'a pas été vérifié sur un téléphone. |
| Captures et icône des stores | **Partiel** | Icônes faites : iOS, adaptative Android, monochrome, 512 et maskable, `app.json`. Textes des fiches mis à jour, maquettes S23 FR/EN prêtes. **Captures réelles (S23) non faites** : le flow Maestro `screenshots.yaml` demande un appareil ou un émulateur, et la capture 08 demande un vrai boîtier. |
| Tout mergé, `.team/` et `.design/` à jour, REPORT.md | **Partiel** | Branches fusionnées dans `redesign`. README du design system et `.design/CHANGELOG.md` commités pendant la revue (`a2ac351`). **`.design/REPORT.md` absent.** La phase 7 reste ouverte dans `PROGRESS.md`. |

## 4. Écarts restants

### 4.1 À corriger maintenant (`dev`, présentation seulement, avant REPORT)

1. **S09, liste des tours : « ▼ +0.00 » en rouge** sur un tour à égalité avec le meilleur (`LapRow` appelle `deltaTone(deltaMs)` sans zone morte). Correction : un delta qui s'arrondit à zéro à l'affichage est neutre (`textDim`, sans flèche). Concrètement, `deltaTone(deltaMs, 5)` à 2 décimales, soit la moitié de l'unité affichée. Ajouter un test.
2. **S09 : libellé de tuile tronqué « RÉGULARI… »** (rangée de 3 tuiles). Un libellé ne doit jamais être coupé : libellé court (« Régul. » ou « Constance »), ou tuile sur deux lignes, ou grille 2 × 2 comme le résumé.
3. **S01 : segments d'étape éteints presque invisibles** (≈ `surfaceAlt` sur `bg`, environ 1,1:1). C'est l'erreur corrigée dans les maquettes en passe 1 (n° 4) et N3 : segments éteints en `textFaint` (≥ 3:1), en clair et en sombre.
4. **S05 : cartes accolées** (environ 2 px entre Source GPS, Circuit et Record, contre 8 à 12 px dans la maquette). Appliquer l'espacement du gabarit (`space(2)` ou `space(3)`) entre les cartes.
5. **S14 : message d'erreur Bluetooth affiché deux fois** (dans la carte et sous « Rechercher »). Le garder une seule fois, sous le bouton.

Puis lead et doc-writer : `.design/REPORT.md` (liens Figma, avant/après, limites de cette revue) et `PROGRESS.md` à jour (README et CHANGELOG déjà commités en `a2ac351`).

### 4.2 Plus tard (hors mission ou dépend d'un appareil ou d'un plan)

- **Appareil** (avec le premier test réel XIAO) : mesure 60 fps selon PERF §5, « Réduire les animations » sur téléphone, captures S23 par Maestro, états S14 redessinés (ondes, trouvé, connecté, batterie) et vérifiés avec un vrai boîtier.
- **Figma** : rejouer `.design/figma-replay/` au retour du quota ou avec un plan Professional (variable `live/flash/faster`, composants 05, icône 06a, guide 06b). Code Connect seulement avec un plan Organization.
- **Live** : message « Record battu » sur le flash ; batterie du boîtier dans `LiveDisplay`. La vitesse et le bouton « Terminer » (appui long) restent dans la barre du bas : **accepté**.
- **Détail** : titre centré dans l'en-tête avec retour et partage, à la place de « Session » + grand titre (à faire en même temps que les flows Maestro qui remontent vers `session-share`) ; « écart cumulé » dans la vue Secteurs (calcul à brancher, donc pas seulement de la présentation) ; taille du cercle d'adhérence.
- **Précision** : hors Live, même nombre de décimales pour les temps de tour d'un même écran (aujourd'hui 51.217 et 51.24 côte à côte à l'accueil). Recommandation : 3 décimales pour les temps hors Live, 2 pour les deltas.
- **Onboarding** : un seul appel à l'action (« Commencer » sous « Suivant » prête à confusion) ; le texte « au centième » ne correspond pas aux 3 décimales affichées.
- **Maquettes** : passer les temps au point (§2), facultatif.

### 4.3 Écarts de COMPARE.md tranchés en faveur de l'app (aucune action)

- Accueil : pas de bouton réglages en haut (l'onglet Réglages existe déjà). Pas de température : il faudrait une source météo et du réseau, ce qui sort du périmètre.
- Résumé : le nom du circuit reste en titre, et la progression reste un `DeltaBadge`, composant du design system plus cohérent qu'une ligne de texte colorée.
- Puces de filtre : la coche sur la puce active est conservée (on ne signale jamais un état par la couleur seule, DIRECTION §2.6).
