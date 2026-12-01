# Tâches — screens

- [ ] C1 — Maquettes HTML de S01-S22, clair + sombre (`.design/mockups/`)
- [ ] C2 — Prototype cliquable des 4 parcours
- [ ] C3 — Specs de mouvement (`motion.html`, avec Réduire les animations)
- [ ] C4 — Partage (story, carré) + captures stores FR/EN
- [ ] C5 — PNG de chaque frame + colonne Maquette dans SCREENS.md
- [ ] C6 — Corrections de la passe 1 de `.design/REVIEW.md` attribuées à screens (3 bloquants S07 + 4 mineurs), PNG regénérés, réponse point par point sous « Passe 1 — réponses screens ».
- [ ] C7 — Passe 2 de `.design/REVIEW.md` : N3 (traits de pagination), N4 (S13b rognée), N5 (couleurs du fond de planche en variables nommées), PNG regénérés.
- [ ] C8 — N6 de « Validation architect » (REVIEW.md) : secteurs S1/S3 non actifs sans fond, secteur actif = trait de 4 px dessous ; regénère S07 et motion.html après la fusion de Y8 (system).

### Phase 6 — implémentation (D2 fusionné le 2026-12-01 : GO)
Lis `.team/briefs/dev.md` (règles de code : node_modules en jonctions, rien à installer, qualité avant DONE, FR/EN, testID conservés). Tu ne touches ni `app/src/design/**` (dev) ni la logique.
- [ ] C9 — Écrans S01-S04 (onboarding, compte) selon `demarrage-compte.html`.
- [ ] C10 — Écrans S12-S20 (circuits, éditeur, KartBox, profil, réglages, karts, simulateur, permissions, à propos) selon `circuits-kartbox.html` et `reglages.html`.
- [ ] C11 — S21 image de partage (`ShareCard` : demande à dev via compte-rendu si c’est dans design/) et textes stores.

## Comptes-rendus

### [screens] 2026-12-01
STATUS: DONE
TASK: C1-C5
CHANGED: .design/mockups/ (7 pages de groupe, index.html prototype, motion.html, store-fr/en.html, frames/, png/ 191, build.mjs, shot.mjs), .design/SCREENS.md (colonne Maquette)
TESTS: ok — build.mjs sans erreur, 191/191 PNG (Edge headless, `node .design/mockups/build.mjs && node .design/mockups/shot.mjs`)
NOTE: aucun outil Figma. Manques pour system : pas d'icônes Google/Apple (règle « pas de marques »), onglets = Piste/Sessions/Circuits/Réglages (i18n) au lieu de Live/Analyse du système. EN des stores traduit à la main dans store.mjs (pas depuis i18n/en). Branche team/screens, non fusionnée.

### [screens] 2026-12-01 — C6
STATUS: DONE
TASK: C6
CHANGED: .design/mockups (screens-a/b, lib.mjs, assets/mockup.css, store.mjs, png/ 191), .design/REVIEW.md (réponses)
TESTS: ok — build sans erreur, 191/191 PNG après merge de redesign
NOTE: bloquants 1-3 et mineurs 4, 5, 8, 9 corrigés ; 6-7 faits par system ; 10 hors périmètre. Branche team/screens à jour avec redesign.

### [screens] 2026-12-01 — C7
STATUS: DONE
TASK: C7
CHANGED: .design/mockups (assets/mockup.css, build.mjs, motion.mjs, screens-b.mjs, png/ 191)
TESTS: ok — build sans erreur, 191/191 PNG
NOTE: N3 `.dots i` en textFaint ; N4 S13b : carte de session entière (carte 150 px, 2 tuiles, progression 64 px) ; N5 plus aucune couleur hex dans mockup.css/build.mjs/motion.mjs (var(--…)). C8 : attend la fusion de Y8 (system).

### [screens] 2026-12-01 — C8
STATUS: DONE
TASK: C8
CHANGED: .design/mockups/assets/mockup.css (.secs), png/S07a-f, png/store-fr-*/store-en-* (16)
TESTS: ok — build sans erreur, S07 et stores regénérés avec `--flash-faster:#0F7F46` (merge de redesign)
NOTE: N6 : secteurs inactifs sans fond + trait 4 px tick-off, actif plein. motion.html lit assets/tokens.css : à jour sans PNG. Les autres PNG (clair/sombre hors Live) n'utilisent pas flash-faster, non regénérés.

### [screens] 2026-12-01 — C9
STATUS: DONE
TASK: C9
CHANGED: app/src/features/onboarding (OnboardingScreen, steps/WelcomeStep, Illustrations), features/auth (AuthPanel, ImportFlow), i18n fr/en onboarding (welcome.record)
TESTS: ok — tsc, expo lint --max-warnings 0, jest 595/595, prettier sur les fichiers modifiés, test:static (testIDs et i18n)
NOTE: progression « Étape n sur 8 » + SegmentedGauge (S01), tirets 24×4 du carrousel, 3 illustrations d'accueil refaites en cartes Cockpit (delta, tracé, progression ; sans boucle, donc sûr sous Réduire les animations), e-mail en principal (S02), import centré + SegmentedGauge 16 segments (S04). Étapes 2-8 et mot de passe oublié (S03) héritent déjà du style Cockpit via les composants D2, non retouchés. `prettier --check .` signale 230 fichiers déjà non formatés hors périmètre (.design, etc.), pas touchés. Branche team/screens, commit sur team/screens.
