# Brief — screens (Sonnet)

Mission : `MISSION.md`, phase 4. Direction : `.design/DIRECTION.md`. Écrans : `.design/SCREENS.md`. Règles d'usage : `.design/GUIDE.md`.

**Figma est épuisé ce mois-ci (plan Starter, voir fin de `.team/DECISIONS.md`) : n'appelle aucun outil Figma.** Les maquettes sont en HTML et réutilisent **uniquement** le design system vivant de `system` : `.design/system/tokens.css` et les classes de `.design/system/index.html` (copie-les dans `.design/mockups/assets/` si besoin, sans les modifier : un manque se signale à `system` via ton compte-rendu).

À produire dans `.design/mockups/` :
1. Un fichier HTML par groupe (Démarrage & compte, Accueil & sessions, Live, Analyse, Circuits & KartBox, Réglages, Partage & stores) : chaque écran et état de `.design/SCREENS.md` dans un cadre téléphone 390×844 (Live en paysage 844×390), en clair et en sombre côte à côte. Textes réels en français (i18n de l'app : `app/src/i18n`).
2. Prototype cliquable (`index.html` + liens entre écrans) des parcours : onboarding complet, démarrer une session, analyser une session, partager.
3. Specs de mouvement (`motion.html`) : franchissement de ligne, nouveau meilleur tour, ouverture d'une session, tracé qui se dessine — animations CSS + durées/courbes des tokens de mouvement, avec variante « Réduire les animations ».
4. Image de partage (story 9:16, carré) et captures des stores FR / EN (`store-*.html`, textes de `store/listing`).
5. Captures PNG de chaque frame (Chrome headless ou `wmux browser screenshot`) dans `.design/mockups/png/` pour la revue.
6. `.design/SCREENS.md` : colonne « Maquette » (fichier#ancre) pour chaque ligne.

Fin : commits `screens: …` sur `team/screens`, compte-rendu dans `.team/tasks/screens.md` (dépôt principal), `wmux notify`.
