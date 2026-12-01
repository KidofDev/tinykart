# Dossier `.design/` — carte

Tout ce qui concerne le design de l'app KartBox / Chrono Karting (direction « Cockpit »). Rien ici n'est
lu par l'app au runtime, sauf `app/src/design/icons.ts` généré depuis `icons/`.

## Où est quoi

| Chemin | Contenu |
|---|---|
| `DIRECTION.md` | Direction retenue et chiffres (couleurs, typo, Live, mouvement). Fait foi. |
| `GUIDE.md` | Règles d'usage pour les composants et les couleurs (« pas de halo », cibles, Live). |
| `SCREENS.md` | Liste des écrans S01 à S24, routes, états, maquette de référence. |
| `CHANGELOG.md` | Avant / après écran par écran, captures, limites. |
| `RESEARCH.md`, `DIRECTIONS.md`, `directions/*.html` | Recherche et trois pistes (A Cockpit, B Paddock, C Laboratoire). |
| `REVIEW.md` | Revues des maquettes (passes 1 et 2, validation architecte). |
| `FIGMA.md` | État du fichier Figma (quota Starter, ce qui est fait). |
| `TOOLS.md` | Outils MCP utilisés et leurs limites. |
| `system/` | Vitrine vivante `index.html` (jetons `tokens.css`, familles, états, clair / sombre). |
| `icons/` | 39 pictogrammes SVG (grille 24, trait 1,75). Source de `app/src/design/icons.ts`. |
| `brand/` | Icône d'app, adaptative, splash, monochrome (SVG et PNG), `make-icons.mjs`. |
| `figma-replay/` | Scripts `use_figma` prêts à rejouer quand le quota Figma revient. |
| `mockups/` | Maquettes HTML (une page par groupe d'écrans, frames, prototype, mouvement, stores). |
| `before/` | 146 captures de l'app avant le redesign, et son README (recette). |
| `after/` | Captures de l'app après le redesign, `COMPARE.html` / `COMPARE.md`, `build-compare.mjs`. |
| `capture/` | Scripts Playwright qui photographient la preview web (`stageA` à `stageC`, `sheet`). |

Hors de `.design/` mais liés : `app/src/design/` (le code du design system, son README et ses tests),
`.team/` (comptes-rendus des équipes, `PERF.md`), `store/listing/` (textes des stores).

## Régénérer

| Quoi | Commande | Où le fichier sort |
|---|---|---|
| Vitrine du design system | `node .design/system/build.mjs` | `.design/system/index.html` (jetons et icônes injectés) |
| Icônes de l'app | `node app/scripts/gen-icons.mjs` | `app/src/design/icons.ts` |
| Icônes et splash de l'app | `node app/assets/brand-src/render.mjs` | `app/assets/images/` |
| Maquettes et PNG | `node .design/mockups/build.mjs && node .design/mockups/shot.mjs` | `.design/mockups/`, `.design/mockups/png/` (191 PNG) |
| Planche avant / après | `node .design/after/build-compare.mjs [light]` | `.design/after/COMPARE.html` (ou `COMPARE-light.html`) |
| Captures « avant » ou « après » | voir `.design/before/README.md` (preview web, Edge, `playwright-core`) | `.design/before/` ou `.design/after/` via `OUT_DIR` |

Les captures demandent la preview web (branche `preview-web-improve`) et un shim `Group` pour Skia : la
recette complète est dans `.design/before/README.md`. Ne rien committer de cette preview sur la branche
de travail.

## Règles rapides

- Source de vérité des valeurs : `DIRECTION.md`, puis `app/src/design/tokens.ts` (les deux doivent rester
  identiques ; `__tests__/tokens.test.ts` vérifie les contrastes).
- Une maquette ne remplace pas le code : l'écart connu est listé dans `after/COMPARE.md` et `CHANGELOG.md`.
- Ne pas modifier une capture « avant » : elle sert de référence.
