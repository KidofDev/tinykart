# Changelog du redesign « Cockpit » — avant / après

Ce qui a changé écran par écran (numéros S01 à S24 de `.design/SCREENS.md`). Les captures « avant »
sont dans `.design/before/`, les « après » dans `.design/after/`. Les maquettes cibles sont dans
`.design/mockups/png/<id>-<clair|sombre>.png`. La planche comparative est `.design/after/COMPARE.html`
(sombre) et `.design/after/COMPARE-light.html` (clair), avec le détail dans `.design/after/COMPARE.md`.

Nommage des fichiers : `S<nn>-<écran>[-<état>]-<sombre|clair>.png`. Téléphone 390 × 844 ; le Live est
en paysage 844 × 390.

Sources : comptes-rendus de `.team/tasks/dev.md` (D0 à D5bis), `.team/tasks/screens.md` (C1 à C12),
`.team/tasks/system.md` (Y1 à Y8), `.design/before/README.md`, `.design/after/README.md`.

## Changements communs

| Sujet | Avant | Après |
|---|---|---|
| Couleurs | accent bleu foncé en clair, dégradés sur les cartes | accent « Cockpit » `#5AA8FF` / `#0E5AA7`, cartes plates (bordure 1 px), pas de dégradé ni de halo |
| Polices | une seule famille | Barlow Condensed (chiffres, titres), Inter (texte), JetBrains Mono (identifiants) |
| Chiffres | proportionnels | tabulaires, sans approche négative sur `numericXL` / `numericL` |
| Jauge | aucune | `SegmentedGauge` (signature) : delta 24 graduations, batterie 8, signal 5, progression 5 à 16 |
| Onglets | barre standard | barre pleine largeur, filet en haut, onglet actif = accent + icône pleine + libellé gras |
| Boutons | variantes anciennes | bouton principal unique par écran, 52 pt, `error` avec liseré `danger` |
| Champs et puces | bordure `border` | bordure `textFaint` (contraste 3:1 pour WCAG 1.4.11), cibles 44 pt |
| Icônes | jeu ancien | 39 pictogrammes de `.design/icons/`, trait 1,75 pt, angles carrés |
| Icône d'app et splash | ancien logo chrono | jauge delta centrée sur zéro, fond `#070B14` |
| Live | cartes et polices anciennes | 3 panneaux de verre, delta ≥ 96 pt, temps au tour 56 pt, secteurs non interactifs |

## Écrans

Les captures « après » citées existent dans `.design/after/`. « Non capturé » veut dire que la capture
n'a pas été faite (voir la section Limites).

| # | Écran | Avant | Après | Captures avant / après |
|---|---|---|---|---|
| S01 | Onboarding (8 étapes) | écrans sans jauge, illustrations anciennes | progression « Étape n sur 8 » avec `SegmentedGauge`, tirets 24 × 4, 3 illustrations en cartes Cockpit (delta, tracé, progression), sans boucle d'animation | `before/S01-onboarding-*` (18 étapes) · `after/S01-onboarding-*` (19 états, dont « après skip » et « après finish ») |
| S02 | Compte : connexion | bouton Google en tête | e-mail en principal, Google / Apple en secondaire | `before/S02-compte-non-configure-*` · pas d'« après » (non capturé : backend absent) |
| S03 | Mot de passe oublié / rappel | style ancien | style Cockpit via les composants D2 | `before/S03-reset-non-configure-*`, `S03-callback-non-configure-*` · pas d'« après » |
| S04 | Import des sessions locales | liste simple | import centré, jauge à 16 graduations | `before/S04-import-rien-a-importer-*` · pas d'« après » (animation non capturée) |
| S05 | Accueil | « Appairer » écrasait le texte d'état, astuce tronquée | salutation et date, carte « Source GPS » avec jauge et « ▲ Bon signal », carte circuit avec tracé, carte record avec badge ★, dernière session ; bouton en tête de carte, texte court « Reconnu au départ », carte « première fois » en `accent`, Démarrer en `lg` | `before/S05-accueil-*` (4 états) · `after/S05-accueil-*` (5 états) |
| S06 | Sessions (fil d'activité) | icône vide = chrono, simulateur en lien | titre et « Records personnels : n circuits », puces 44 pt, cartes (meilleur temps en grand, badge, tracé) ; icône drapeau, bouton secondaire pleine largeur | `before/S06-sessions-*` · `after/S06-sessions-*` |
| S07 | Live (paysage) | fond coloré pour un bruit de ±10 ms, libellés manquants | 3 panneaux de verre, jauge 24 graduations instantanée, ▲ PLUS RAPIDE / ▼ PLUS LENT, zone morte de 25 ms (fond neutre si l'écart est petit), « Temps du tour » à 14 pt, chiffres blancs sous le flash, secteurs S1…Sn non interactifs | `before/S07-live-attente-*`, `-plus-rapide-*`, `-flash-tour-*` · `after/S07-live-attente-*`, `-plus-rapide-*`, `-flash-tour-*` |
| S08 | Résumé de fin de session | chiffre-clé en 112 pt, 3 tuiles | chiffre en `numericL` (56 pt), héros violet si record, tuiles en grille 2 × 2, coach avec jauge, « Voir l'analyse » en `lg` | `before/S08-resume-*` · `after/S08-resume-fin-session-premiere-*` |
| S09 | Détail de session | titre `display` sur 2 lignes, tuiles grandes, graphe de 180 pt, icône réglages pour le menu | titre `title`, tuiles `M`, graphe de 110 pt, vues Tour / Secteurs / Carte, tuiles Meilleur + V. max, `LapRow`, courbe de vitesse colorée `speedScale`, icône `more`, légende min / max de l'échelle de vitesse, feuille d'actions | `before/S09-detail-session-*` · `after/S09-detail-session*` (dont `-secteurs`) |
| S10 | Comparaison de tours | liste plate | cartes par bloc, écart final | `before/S10-comparaison-tours-*` · `after/S10-comparaison-tours-*` |
| S11 | Carte et tracé | carte avec fond, curseur bleu | tracé coloré `speedScale`, légende lent → rapide, curseur et sélection en `text` avec liseré `bg` (jamais `accent`). Animation de dessin non capturée | `before/` : vu dans S09 / S10 / S13 · `after/S11-carte-detail-*` |
| S12 | Circuits : liste | liste simple | cartes (miniature, badge record, « Créer » en pied) | `before/S12-circuits-*` · `after/S12-circuits-*` (liste, vide, squelette) |
| S13 | Circuit : détail, création, éditeur | éditeur simple | faits sous la carte, 2 tuiles Record / Sessions, carte Progression ; éditeur avec instruction en bandeau `accent`, Enregistrer en pied | `before/S13-circuit-detail-*`, `before/S13-editeur-ligne-*` · `after/S13-editeur-ligne-placee-*` |
| S14 | KartBox : appairage | écran ancien | `BatteryIndicator` en jauge à 8 graduations | `before/S14-*` (partiel) · `after/S14-kartbox-etat-initial-*`, `-recherche-*` |
| S15 | Profil et progression | feuille ancienne | feuille « Profil pilote » en style Cockpit | `before/S15-*` · `after/S15-profil-feuille-*` |
| S16 | Réglages | sections anciennes | `Segmented` plein `accent`, `Toggle` bordé `textFaint`, section Compte non capturée | `before/S16-reglages-*` · `after/S16-reglages-*` (simple, bas, avancé) |
| S17 | Karts | liste ancienne | `TextField` 48 pt, `Card` plate | `before/S17-*` · `after/S17-karts-vide-*` |
| S18 | Simulateur | simple | vitesse dans une carte, « Lancer » en pied (×1 / ×2 / ×4 ; la maquette montre ×8, non implémenté) | `before/S18-*` · `after/S18-simulateur-*` |
| S19 | Permissions (localisation en arrière-plan) | texte ancien | titre à gauche, points dans une carte, « Pas maintenant » en secondaire | `before/S19-*` · `after/S19-permission-arriere-plan-*` |
| S20 | À propos / Quoi de neuf | liste ancienne | composants Cockpit, « Quoi de neuf » non capturé | `before/S20-*` · `after/S20-a-propos-*` |
| S21 | Image de partage | carte 4:5 avec dégradé | fond `bg` uni, format `story` 9:16 ou `square` 1:1 (sélecteur dans la feuille), badge « Record personnel » | `before/S21-*` · `after/S21-image-de-partage-*` |
| S22 | États transverses | toast et feuilles anciens | toast `surfaceAlt` avec icône, feuille d'actions, export, renommer | `before/S22-*` (partiel) · `after/S22-*` |
| S23 | Captures des stores | non faites | textes FR / EN mis à jour (« story 9:16 ou carré 1:1 ») ; captures Maestro sur appareil non faites | `store/listing/` ; pas de capture |
| S24 | Icône d'app et splash | ancien logo | jauge delta sur fond `#070B14`, adaptative (premier plan dans la zone sûre), splash avec le motif seul | `before/S24-*` · `after/S24-icon.png`, `S24-android-icon-*`, `S24-splash-icon.png` |

## Écarts connus (à arbitrer)

- Virgule décimale : les maquettes écrivent `0:42,318` et `−0,214`, l'app affiche `0:42.318` (format de
  `@chrono/timing-core`, utilisé par les tests et Maestro). Décision du lead.
- Live : pas de batterie ni de vitesse dans `LiveDisplay` (la vitesse est dans la barre du bas de
  `LiveScreen`) ; le bouton « Terminer » est à appui long dans cette barre.
- Accueil : pas de bouton réglages en haut à droite ; pas de température dans la date.
- Détail : en-tête par défaut (« Session ») au lieu d'un titre centré ; pas d'« écart cumulé » dans la
  vue Secteurs.
- Résumé : pas de tuile « V. max » dans les données (absente de `computeInsights`) — la version livrée
  affiche une grille 2 × 2 avec les autres tuiles.
- Puces : la puce active porte une coche, la maquette non.
- Icône d'app : première version validée à l'œil, à valider par le propriétaire.

## Limites

- **Figma partiel** : le plan Starter a coupé `use_figma` pendant Y4 / Y5. Fait : 8 collections, 150 variables,
  3 composants (Bouton, Badge, Jauge segmentée), 38 icônes, 12 styles de texte. Pas fait : champs, onglets,
  carte de session, tuile de stat, barre de delta, liste de tours, carte de circuit, graphes, feuille,
  toast, état vide, squelette, page Guide. La variable `live/flash/faster` vaut encore `#138A4E` dans Figma
  (la valeur retenue est `#0F7F46`). Détail dans `.design/FIGMA.md`.
- **Code Connect impossible** sur le plan Figma Starter : la table composant ↔ fichier de
  `app/src/design/README.md` le remplace.
- **Fps non mesurés sur appareil** : aucun appareil disponible. Les mesures sont des sondes Jest
  (`perf.test.tsx`) : Live 0 rendu par seconde sans GPS, 25 par seconde à 25 Hz ; liste Sessions de 200
  cartes à 525 – 566 ms, contre 839 – 859 ms avant. Le protocole sur appareil est dans `.team/PERF.md`.
  La liste Sessions n'est pas virtualisée.
- **Captures non faites** (liste de `.design/before/README.md`, reprise dans `.design/after/README.md`) :
  - S02 à S04 : connexion e-mail, Google, Apple, erreur, chargement, lien invalide, import animé (backend
    absent de la preview) ;
  - S05 et S14 : GPS faible et bon, KartBox connectée, trouvée, batterie (pas de GPS ni de BLE en preview) ;
  - S07 : Live « plus lent » et « meilleur tour » (le simulateur reste à ±0,02 s) ; les états « après »
    viennent d'une route de contrôle non commitée (`/zz-preview-live`) ;
  - S20 : « Quoi de neuf » ;
  - S23 : captures des stores, produites par Maestro sur appareil ;
  - animations (tracé, jauges, tirer pour rafraîchir), carte sans fond (MapLibre est remplacé par un shim
    en preview) ;
  - S11 : animation de dessin du tracé.
- **Preview web** : graphes Skia rendus en SVG à l'état final, polices et ombres légèrement différentes du natif.
