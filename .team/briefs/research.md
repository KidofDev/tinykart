# Brief — research (Sonnet)

Mission : `MISSION.md`, phases 1 et 2. App : chrono GPS de karting (Expo / React Native), écrans listés dans `.design/SCREENS.md`. Design actuel : `app/src/design/README.md` et `app/src/design/tokens.ts` (accent cyan, fond sombre).

Contraintes vérifiées (`.design/TOOLS.md`) :
- **Mobbin indisponible** (plan payant). Remplace-le par des pages publiques (sites officiels, fiches App Store / Play des apps citées, articles de designers) via le navigateur wmux (`wmux browser open / get-text / screenshot`, visible par l'utilisateur). Aucune image d'app tierce dans le dépôt.
- **Muzli Free : une seule séance de 2 h**, qui démarre au premier appel Muzli. Écris d'abord toute ta liste de requêtes, puis enchaîne-les dans la même séance. Applique les instructions du serveur Muzli (partir de 2-3 références fortes par direction, en retenir la signature, éviter les looks par défaut des IA, créditer les auteurs). Si Muzli annonce la fin de la séance, continue sans.
- Figma : tu peux créer un fichier (`create_new_file`, nom « Chrono Karting — Directions ») et y écrire avec `use_figma` (charge le skill `figma-use` avant). **Aucun outil de lecture Figma** (budget de 20 par mois, réservé). Note le lien dans `.design/FIGMA.md` (dépôt principal).

Livrables (dans ton worktree, branche `team/research`, commits `research: …`) :
1. `.design/RESEARCH.md` : pour chaque référence, le lien, l'auteur si connu, ce qu'on en retient en une phrase ; puis 10 principes de design pour une app de chrono karting.
2. `.design/DIRECTIONS.md` : 3 directions distinctes, construites sur des références différentes. Pour chacune : nom, intention en 2 phrases, palette clair + sombre (hex, contrastes WCAG calculés : texte / fond ≥ 4,5, grands chiffres ≥ 3), typographies (libres : Google Fonts ou système, chiffres tabulaires), style d'icônes, cartes et graphes, principe de mouvement, références sources. Rouge / vert restent réservés à « plus lent » / « plus rapide » ; aucune couleur de marque (orange Strava, rouge COROS…).
3. Esquisses de 2 écrans par direction (Live paysage + détail de session) : une page par direction dans le fichier Figma. Si Figma refuse l'écriture, fais-les en HTML statique dans `.design/directions/<nom>.html` et ouvre-les dans le navigateur wmux.

Puis compte-rendu (voir `.team/PROTOCOL.md`) : le lead fera choisir une direction par `architect`.
