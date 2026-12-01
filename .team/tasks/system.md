# Tâches — system

- [ ] Y1 — Variables (couleurs clair/sombre, typo, espacements, rayons, ombres, mouvement)
- [ ] Y2 — Composants avec variantes et états
- [ ] Y3 — Icônes (Figma + SVG dans .design/icons/)
- [ ] Y4 — Icône d'app et splash
- [ ] Y5 — Page Guide

### Suite après blocage Figma (lead, 2026-12-01)
- [ ] Y2b — Composants en HTML : `.design/system/index.html` (+ `tokens.css` généré depuis `.design/DIRECTION.md`), toutes les familles avec variantes et états, clair/sombre (bascule), ouvrable dans le navigateur wmux.
- [ ] Y4b — Icône d’app finale (iOS 1024, Android adaptative premier plan/fond) + splash en SVG/PNG dans `.design/brand/`.
- [ ] Y5b — `.design/GUIDE.md` (règles d’usage composants et couleurs, dont « pas de halo »).
- [ ] Y6 — `.design/figma-replay/*.js` : les scripts `use_figma` des composants et du Guide, prêts à rejouer quand le quota Figma revient.

## Comptes-rendus

### 2026-12-01 [system] — compte-rendu partiel
STATUS: BLOCKED
TASK: Y2 (partiel), Y4 (SVG seulement), Y5 (non fait) ; Y1 et Y3 DONE
CHANGED: .design/FIGMA.md, .design/icons/*.svg (38), .design/brand/*.svg (4) — commits c8d769b + suivant sur team/system
TESTS: sans objet (aucun code)
NOTE: `use_figma` renvoie « tool call limit on the Starter plan » : les écritures comptent aussi. Starter = 1 mode/collection → clair/sombre en deux collections. Détail et ids dans .design/FIGMA.md. Reste : ~14 familles de composants, frames d'icône dans Figma, page Guide (texte prêt dans ma session, sinon à rédiger en markdown dans .design/GUIDE.md). Les icônes gardent les formes de icons.ts, seul le trait change (1,75, angles carrés) ; l'icône d'app est un motif de jauge provisoire.
