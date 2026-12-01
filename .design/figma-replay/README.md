# figma-replay — scripts `use_figma` à rejouer

Fichier cible : « Chrono Karting — Design system » (`RT8VgqRaLRkKTuwSSRK24E`, voir `.design/FIGMA.md`). Chaque fichier est le corps d'un appel `use_figma` (charger les skills `figma-use` et `figma-generate-library`, passer `sessionId`).
Ordre et état :

| Fichier | Contenu | État |
|---|---|---|
| `01-variables.js` | 8 collections, 150 variables | **déjà joué** (2026-12-01), idempotent |
| `02-text-styles.js` | 12 styles `type/*` | **déjà joué**, idempotent |
| `03-core-components.js` | Bouton, Badge, Jauge segmentée | **déjà joué** (version corrigée ici), idempotent |
| `04-icons.js` | 38 icônes `icon/*` (généré) | **déjà joué**, idempotent |
| `05-other-components.js` | Champ, Tuile, Carte de session, Toast, État vide, Squelette | **non testé** |
| `06a-app-icon.js` | frames icône d'app, adaptative, splash (généré) | **non testé** |
| `06b-guide.js` | page « Guide » tirée de `GUIDE.md` (généré) | **non testé** |

À rejouer au retour du quota (ou plan Professional) : `05`, `06a`, `06b`, un appel chacun, dans l'ordre, un contrôle visuel (`screenshot()` dans le même appel) après chacun.
Pas encore écrits (référence : `.design/system/index.html`) : barre d'onglets, liste de tours, carte de circuit, graphes, feuille modale, barre de delta, panneaux Live.

Régénérer 04 / 06a / 06b après un changement d'icône ou du Guide : `node .design/figma-replay/build-replay.mjs`.
Limites connues : Starter = 1 mode par collection (composants liés à `Couleurs Sombre`) ; une page par appel ; `use_figma` compte dans le quota.
