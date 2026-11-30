# Brief — system (Sonnet)

Mission : `MISSION.md`, phase 3. Direction choisie : `.design/DIRECTION.md` (ne la mélange avec aucune autre).

Tu possèdes dans Figma les pages « Design system », « Icônes » et « Guide » du fichier « Chrono Karting — Design system » (crée-le avec `create_new_file`, lien dans `.design/FIGMA.md`). Charge le skill `figma-generate-library` puis `figma-use` avant `use_figma`.

Contraintes (`.team/PROTOCOL.md`, section Figma) :
- Plan Starter : **aucun outil de lecture Figma** sauf accord du lead (budget de 20 par mois). `use_figma` (écriture) est exempt : fais-lui renvoyer les ids des variables, styles et composants créés, et note-les dans `.design/FIGMA.md` (l'agent `screens` en aura besoin sans relire le fichier).
- Si Figma refuse (limite de pages du plan Starter), répartis sur plusieurs fichiers et note-le.

À produire :
1. **Variables** : collections Couleurs (modes Clair / Sombre, noms sémantiques identiques à `app/src/design/contract.ts` + `tokens.ts` : bg, surface, surfaceAlt, border, text, textDim, textFaint, accent, onAccent, faster, slower, personalBest, warning, danger, signal*, speedScale, sectors), Typo (échelle complète, chiffres tabulaires pour le chrono), Espacements, Rayons, Ombres, Mouvement (durées, courbes de `app/src/design/motion/durations.ts`).
2. **Composants** avec variantes et états (défaut, pressé, désactivé, chargement, erreur) : boutons, champs, onglets, barre de navigation, carte de session, tuile de stat, barre de delta, liste de tours, carte de circuit, graphes (vitesse, delta, G), feuille modale, toast, état vide, squelette, badges (meilleur tour, record).
3. **Icônes** : jeu original et cohérent (traits dessinés en vecteurs via `use_figma`, ou `generate_vector_illustration` si disponible), pas d'icônes de marques. Exporte aussi chaque icône en SVG dans `.design/icons/` de ton worktree (le dev les intégrera).
4. **Icône d'app et splash** dans la nouvelle identité, SVG source dans `.design/brand/` + frames aux tailles iOS (1024) et Android adaptative (108 dp, premier plan / fond).
5. Page « Guide » : règles d'usage des composants et des couleurs.

Fin : commit `system: …` sur `team/system`, compte-rendu dans `.team/tasks/system.md` (dépôt principal), `wmux notify`.
