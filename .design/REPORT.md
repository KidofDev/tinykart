# Rapport final — refonte graphique « Cockpit »

Branche : `redesign` (depuis `improve`). Dates : 30 novembre – 1er décembre 2026.
Revue finale : `.design/FINAL_REVIEW.md` (architect). Changements écran par écran : `.design/CHANGELOG.md`.

## En bref

L'application a une nouvelle identité visuelle, **« Cockpit »**, construite sur une signature : la **jauge segmentée**. Elle indique l'écart, la batterie, le signal et la progression, et se lit d'un coup d'œil comme une batterie.
Tous les écrans de l'app (S01 à S22) utilisent les nouveaux jetons et composants. L'icône, l'icône adaptative et le splash sont nouveaux.
**La logique n'a pas changé** : aucun fichier de `packages/`, `supabase/`, `services/`, `data/` ni `stores/` n'a été modifié. La CI complète est verte : 611 tests app, 34 protocole, 80 timing-core, 41 RLS, format, lint, typecheck, testID et i18n.

## Liens

| Quoi | Où |
|---|---|
| Figma — 3 directions explorées | https://www.figma.com/design/ip0TKsLQyz50fXltPFdElo |
| Figma — design system (variables, icônes, Bouton / Badge / Jauge) | https://www.figma.com/design/RT8VgqRaLRkKTuwSSRK24E |
| Design system complet (HTML, clair / sombre) | `.design/system/index.html` |
| Règles d'usage | `.design/GUIDE.md` |
| Direction et jetons définitifs | `.design/DIRECTION.md` |
| Maquettes (24 écrans, clair / sombre), prototype cliquable | `.design/mockups/index.html`, PNG dans `.design/mockups/png/` |
| Spécifications de mouvement | `.design/mockups/motion.html` |
| Recherche (références créditées, 10 principes) | `.design/RESEARCH.md` |
| Avant / après | `.design/before/`, `.design/after/`, planches `.design/after/COMPARE*.html` |
| Revue des maquettes (2 passes + validation) | `.design/REVIEW.md` |
| Utiliser le design system dans le code | `app/src/design/README.md` (table composant ↔ fichier) |
| Performances | `.team/PERF.md` |

## Ce qui a été fait

1. **Recherche** : une séance Muzli et des pages publiques. Références créditées et 10 principes, dont « lisible à 1 m en plein soleil » et « chiffres tabulaires ».
2. **Trois directions** : Cockpit, Paddock et Laboratoire, esquissées dans Figma et en HTML. L'architecte a choisi **Cockpit**, avec 9 ajustements, pour la lisibilité en piste, la clarté pour un débutant et l'originalité. Aucune confusion n'est possible avec Strava, COROS ou RaceBox.
3. **Design system** :
   - jetons clair / sombre (accent `#5AA8FF` / `#0E5AA7`, aucun halo ni dégradé) ;
   - Barlow Condensed pour les chiffres et Inter pour le texte ;
   - 38 icônes originales ;
   - composants avec leurs états, dont SegmentedGauge, Badge, LapRow et la barre d'onglets.
4. **Maquettes** : 191 frames, prototype des 4 parcours, mouvement, partage et captures des stores FR / EN. Deux passes de revue, puis validation par l'architecte.
5. **Implémentation** :
   - Live : 3 panneaux de verre, delta d'au moins 96 pt, jauge de 24 graduations, chiffres blancs sous le flash, zone morte de 25 ms pour que la couleur du fond ne contredise jamais le libellé.
   - Accueil, sessions, résumé, détail (vues Tour / Carte / Secteurs) et comparaison.
   - Onboarding, compte, circuits, réglages et écrans secondaires.
   - Image de partage en story 9:16 ou en carré 1:1.
   - Nouvelles icônes et splash.
6. **Vérification** :
   - captures avant (146) et après, comparaison avec les maquettes, écarts corrigés ;
   - « Réduire les animations » respecté ;
   - performance du rendu améliorée : Live à 87–129 ms/s contre 86–408 ms/s avant, liste de 200 sessions à environ 550 ms contre environ 850 ms.

## Limites (ce qui n'a pas pu être fait ici)

- **Figma partiel** : le plan Starter limite aussi les appels d'écriture du MCP, et le quota a été épuisé après les variables, les icônes et 3 composants. Le reste existe en HTML. Les appels Figma restants sont prêts dans `.design/figma-replay/`. Clair et sombre sont dans 2 collections, car le plan Starter n'autorise qu'un mode par collection. La variable `live/flash/faster` vaut encore l'ancienne valeur.
- **Code Connect impossible** : la fonction est réservée aux plans Organization et Enterprise. Elle est remplacée par la table composant ↔ fichier de `app/src/design/README.md`.
- **Mobbin indisponible** : son MCP exige un plan payant, donc pas de collection `tinykart-refonte`.
- **60 fps non mesurés sur appareil**, faute de téléphone ou d'émulateur. À la place, les sondes de rendu Jest. Le protocole pour un appareil est dans `.team/PERF.md`.
- **Captures des stores (S23)** : les maquettes FR / EN sont prêtes, mais les vraies captures demandent `npm run screenshots` (Maestro sur un appareil), et l'une d'elles demande un vrai boîtier KartBox.
- **États non capturés** (pas de backend ni de matériel dans la preview web) : connexion et erreurs de compte, GPS faible ou bon, KartBox trouvée ou connectée. Voir `.design/before/README.md`.
- **Mise en page partielle** : S14 (KartBox), S15, S17 et S20 ont les nouveaux jetons et composants, mais pas toute la mise en page des maquettes.

## À faire ensuite

1. **Avec un téléphone** :
   - `eas build --profile preview`, puis vérifier le Live en plein soleil, mesurer les fps (PERF.md §5) et « Réduire les animations » ;
   - `npm run screenshots` pour les captures des stores.
2. **Quand le quota Figma revient**, ou avec un plan Professional à 200 appels par jour : rejouer `.design/figma-replay/` (README dans ce dossier).
3. **Plus tard** (FINAL_REVIEW §4.2) :
   - Live : « Record battu » sur le flash ;
   - Détail : écart cumulé par secteur ;
   - même nombre de décimales pour les temps d'un même écran ;
   - onboarding : un seul bouton d'action par étape ;
   - maquettes : remplacer la virgule des temps par un point (décision : les temps s'écrivent avec un point, comme en chronométrage).
4. **Publier** : fusionner `redesign` dans la branche voulue (aucun push n'a été fait), puis suivre `docs/PUBLISHING.md`.

## Équipe

Équipe d'agents dans wmux (voir `docs/TEAM.md`) :
- lead en Opus ;
- workers en Sonnet : research, system, screens, dev ;
- subagents : architect (Opus), reviewer et fixer (Sonnet), scout, test-runner et doc-writer (Haiku).

Opus n'a servi qu'à architect (3 appels : choix de la direction, validation des maquettes, revue finale) et à la session du lead. Le détail est dans `.team/USAGE.md`. Aucune escalade de modèle n'a été nécessaire.
Une limite d'usage de 5 h a été atteinte deux fois. Les agents ont repris seuls, et l'état est resté dans `.team/`.
