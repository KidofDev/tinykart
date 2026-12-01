# MISSION : refonte graphique complète de l'app chrono karting avec les MCP de design (Mobbin, Muzli, Figma)

Tu es le **Lead**. Ta mission : faire une **refonte graphique complète** de l'application, de la recherche d'inspiration jusqu'au code, en t'appuyant sur les serveurs MCP de design connectés : **Mobbin** (vrais écrans et parcours d'apps), **Muzli** (références de design, palettes, tendances), **Figma** (design system, maquettes, passage au code). Le résultat : une identité visuelle originale, un design system complet dans Figma, toutes les maquettes, et l'app réimplémentée à l'identique, prête à publier.

Tu travailles avec l'équipe d'agents décrite dans `TEAM_SETUP_PROMPT.md` / `docs/TEAM.md` (un pane wmux par agent, un modèle par rôle). Si l'équipe n'est pas en place, applique d'abord le skill `team-up`.

## Règles (non négociables)

1. **Aucune question, aucune pause.** Décide, note en 1 ligne dans `.team/DECISIONS.md`, continue jusqu'à la Definition of Done. Tiens `.team/PROGRESS.md` à jour pour que `/team-resume` puisse reprendre à tout moment.
2. **Inspiration, jamais copie.** On prend les bonnes idées des références (une structure, un principe, un mouvement), jamais une mise en page reproduite, un logo, une couleur de marque (orange Strava, rouge COROS…), une illustration ou une image. Les images de Mobbin et Muzli ne vont jamais dans l'app ni dans Figma. Quand une référence a un auteur connu, cite-le dans `.design/RESEARCH.md` avec le lien.
3. **Ne casse rien.** La logique (chrono, BLE, auth, synchro) ne change pas : la refonte touche l'interface. Tests au vert à chaque merge.
4. **Garde-fous** : branche dédiée `redesign`, jamais de `git push --force` ni de push sur `main`, aucun secret dans le dépôt, aucune soumission aux stores, jamais de Fable.
5. **Vérifie avant d'utiliser** : liste les serveurs MCP réellement connectés (`claude mcp list`) et les outils de chacun. Les noms d'outils cités ici sont indicatifs : utilise ceux qui existent vraiment. Si un serveur Figma propose des skills (`/figma-use`, `/figma-generate-library`, `/figma-generate-design`, `/figma-design-to-code`, `/figma-code-connect`), **charge le skill correspondant avant d'appeler l'outil**, comme l'exigent ses instructions.
6. **Si un MCP manque ou atteint sa limite** : note-le dans `.team/DECISIONS.md` et continue avec les autres. Muzli en offre gratuite ne permet qu'un design par semaine : si Muzli indique que la limite est atteinte, continue avec Mobbin et Figma. Si l'écriture dans Figma est refusée (droits, limite de pages du plan), répartis le travail sur plusieurs fichiers, ou construis les écrans en HTML et importe-les avec l'outil d'import HTML de Figma s'il existe.

---

## Équipe pour cette mission

| Pane wmux | Modèle | Rôle |
|---|---|---|
| `lead` | sonnet | Orchestration, merges, suivi |
| `research` | sonnet | Recherche Mobbin + Muzli, moodboard |
| `system` | sonnet | Design system dans Figma (tokens, composants, icônes) |
| `screens` | sonnet | Maquettes de tous les écrans dans Figma |
| `dev` | sonnet | Implémentation dans le code |

Subagents : `architect` (opus) pour choisir la direction artistique et faire la revue finale ; `reviewer` (sonnet) pour les critiques de maquettes et de code ; `scout`, `test-runner`, `doc-writer` (haiku).

**Figma et le travail en parallèle** : un seul agent écrit à la fois sur une même page Figma. `system` possède la page « Design system », `screens` possède les pages d'écrans. `screens` ne commence qu'une fois les composants de base publiés par `system`.

---

## Phase 0 — État des lieux (lead)

- Inventaire des MCP et outils disponibles → `.design/TOOLS.md`.
- Lance l'app en mode simulateur et fais une capture de **chaque écran actuel** (clair et sombre) → `.design/before/`.
- Liste tous les écrans et états à redessiner → `.design/SCREENS.md` : onboarding (toutes les étapes), connexion / création de compte, accueil / fil d'activité, écran **Live** (paysage), détail de session, comparaison de tours, carte et tracé, circuits (liste, création), appairage KartBox, profil et progression, réglages, image de partage, états vides, erreurs, chargements, « Quoi de neuf », captures des stores.

## Phase 1 — Recherche (agent `research`)

**Mobbin** (`search_flows`, `search_screens`, `search_sections`) :
- Parcours à étudier : onboarding d'apps sportives, création de compte, enregistrement d'une activité en direct, détail d'activité avec carte, comparaison de performances, tableaux de bord de progression, appairage d'un appareil Bluetooth, partage d'activité.
- Apps à regarder en priorité : Strava, COROS, Garmin Connect, Whoop, Oura, Nike Run Club, apps de télémétrie auto/moto, apps de F1. Élargis à d'autres catégories quand un pattern y est mieux fait.
- Crée une collection Mobbin `tinykart-refonte` et sauvegarde-y les meilleurs écrans et parcours.

**Muzli** (`get_references`, `search_designs`, `get_collection`, `find_by_color`, `get_trending`) :
- Références d'identité visuelle (sport mécanique, instruments de précision, télémétrie), palettes, typographies, mouvements d'interface.
- Respecte ses règles : partir de 2-3 références fortes par direction, en retenir la **signature** (l'idée dont on se souvient), et éviter les « looks par défaut » des IA (fond blanc cassé + titre serif + accent terracotta, dégradé violet, page sombre avec un seul accent néon) sauf si une référence y mène vraiment.

Livrable `.design/RESEARCH.md` : pour chaque référence, le lien, l'auteur si connu, et **ce qu'on en retient en une phrase**. Plus une synthèse : 10 principes de design pour une app de chrono karting (ex. lisible à 1 m en plein soleil, chiffres tabulaires, une action principale par écran…).

## Phase 2 — Direction artistique (`research` puis `architect`)

- `research` propose **3 directions distinctes**, chacune construite à partir de références différentes : nom, intention en 2 phrases, palette (clair + sombre), typographies, style d'icônes, style de cartes et de graphes, principe de mouvement, et 2 écrans clés esquissés dans Figma (Live + détail de session).
- Vérifie les contrastes de chaque palette (`check_palette` si disponible, sinon calcul WCAG AA).
- `architect` choisit **une** direction selon ces critères, dans l'ordre : lisibilité en piste, clarté pour un débutant, originalité (aucune confusion possible avec Strava ou COROS), cohérence clair/sombre, faisabilité en code. Il note le choix et ses raisons dans `.team/DECISIONS.md` et `.design/DIRECTION.md`. Pas de mélange de directions.

## Phase 3 — Design system dans Figma (agent `system`)

Charge `/figma-generate-library` (ou l'équivalent disponible). Si un fichier Figma de l'app existe déjà, réutilise-le ; sinon crée-le et note son lien dans `.design/FIGMA.md`.

- **Variables / tokens** : couleurs (sémantiques, modes clair et sombre), typographie (échelle complète, **chiffres tabulaires** pour tout ce qui est chrono), espacements, rayons, ombres, jetons de mouvement (durées, courbes).
- **Composants** avec variantes et états (défaut, pressé, désactivé, chargement, erreur) : boutons, champs, onglets, barre de navigation, cartes de session, tuiles de stats, barre de delta, liste de tours, carte de circuit, graphes (vitesse, delta, G), feuilles modales, toasts, états vides, squelettes de chargement, badges (meilleur tour, record).
- **Icônes** : un jeu original et cohérent (générateur de vecteurs Figma si disponible), pas d'icônes de marques.
- **Icône d'app et splash** dans la nouvelle identité, déclinées aux tailles iOS et Android.
- Page « Guide » : règles d'usage de chaque composant et des couleurs.

## Phase 4 — Maquettes (agent `screens`)

Charge `/figma-generate-design` (ou l'équivalent). Utilise **uniquement** les composants et variables du design system (`search_design_system`).

- Tous les écrans et états de `.design/SCREENS.md`, en clair et en sombre, au format téléphone (et paysage pour le Live).
- Prototype cliquable des parcours principaux : onboarding complet, démarrer une session, analyser une session, partager.
- Spécifications de mouvement des transitions et micro-interactions clés (franchissement de ligne, nouveau meilleur tour, ouverture d'une session, tracé qui se dessine).
- Image de partage (format story et carré) et **captures d'écran des stores** avec textes FR/EN.

## Phase 5 — Revue des maquettes (`reviewer`, puis `architect`)

- Capture de chaque frame (`get_screenshot`) et critique écrite dans `.design/REVIEW.md` : hiérarchie, lisibilité à 1 m pour le Live, contrastes AA, cibles tactiles de 44 pt minimum, cohérence avec le design system, ressemblance trop forte avec une référence.
- Corrections par `system` / `screens`, puis deuxième passe. `architect` valide avant l'implémentation.

## Phase 6 — Implémentation (agent `dev`)

Charge `/figma-design-to-code` et `/figma-code-connect` (ou les équivalents).
- **Tokens** : exporte les variables Figma (`get_variable_defs`) vers `app/src/design/tokens` (une seule source de vérité, modes clair/sombre).
- **Composants** : réécris les composants du design system dans le code, puis relie chaque composant Figma à son composant code avec Code Connect.
- **Écrans** : pour chaque écran, récupère le contexte Figma (`get_design_context`) et adapte-le au code existant en réutilisant les composants et la navigation déjà en place. Le contexte Figma est une référence, pas du code à coller.
- Animations selon les spécifications de mouvement, en respectant « Réduire les animations ».
- Nouvelle icône, splash, captures des stores intégrées.

## Phase 7 — Vérification (lead + `reviewer` + `test-runner`)

- Capture de chaque écran de l'app en simulateur → `.design/after/`, comparée côte à côte avec la frame Figma correspondante ; écarts corrigés.
- Tests unitaires et E2E au vert, typecheck et lint propres, 60 fps sur l'écran Live et les listes.
- `doc-writer` met à jour `app/src/design/README.md` (comment utiliser le design system) et `.design/CHANGELOG.md` (avant/après).

## Definition of Done

- [ ] `.design/RESEARCH.md` avec références sourcées et créditées, collection Mobbin créée
- [ ] Direction artistique choisie et justifiée dans `.design/DIRECTION.md`
- [ ] Design system Figma complet (variables clair/sombre, composants avec états, icônes, icône d'app)
- [ ] Toutes les maquettes de `.design/SCREENS.md` en clair et sombre, prototypes et specs de mouvement
- [ ] Revue des maquettes faite et validée par `architect`
- [ ] Tokens, composants et écrans implémentés dans l'app, Code Connect en place
- [ ] Captures avant/après, écarts Figma ↔ app corrigés
- [ ] Tests, typecheck, lint au vert ; 60 fps ; « Réduire les animations » respecté
- [ ] Captures et icône des stores prêtes
- [ ] Tout mergé dans `redesign`, `.team/` et `.design/` à jour, rapport final dans `.design/REPORT.md` (liens Figma, avant/après, limites)

**Commence maintenant par la règle 5, puis la Phase 0.**
