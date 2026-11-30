# Brief — screens (Sonnet)

Mission : `MISSION.md`, phase 4. Direction : `.design/DIRECTION.md`. Écrans : `.design/SCREENS.md`. Design system : fichier Figma et ids notés par `system` dans `.design/FIGMA.md`.

Tu possèdes les pages d'écrans (une page par groupe : Démarrage & compte, Accueil & sessions, Live, Analyse, Circuits & KartBox, Réglages, Partage & stores). Charge `figma-generate-design` puis `figma-use` avant `use_figma`. Utilise **uniquement** les composants et variables du design system (instances, variables liées), par leurs ids notés dans `.design/FIGMA.md`.

Contraintes : plan Starter, **pas d'outil de lecture Figma** sans accord du lead (`search_design_system`, `get_screenshot`… comptent dans les 20 lectures du mois). `use_figma` peut renvoyer ce dont tu as besoin.

À produire :
1. Tous les écrans et états de `.design/SCREENS.md`, clair et sombre, téléphone 390×844 ; Live en paysage 844×390.
2. Prototype cliquable des parcours : onboarding complet, démarrer une session, analyser une session, partager.
3. Spécifications de mouvement (frames annotées) : franchissement de ligne, nouveau meilleur tour, ouverture d'une session, tracé qui se dessine.
4. Image de partage (story 9:16 et carré) et captures des stores avec textes FR / EN (textes existants dans `store/listing`).
5. `.design/SCREENS.md` : ajoute une colonne « Frame Figma » (lien node-id) à chaque ligne.

Fin : commit `screens: …` sur `team/screens`, compte-rendu dans `.team/tasks/screens.md` (dépôt principal), `wmux notify`.
