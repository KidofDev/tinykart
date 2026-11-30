# Recherche — refonte graphique « Chrono Karting »

Date : 2026-11-30. Agent : research. Aucune image de tiers n'est copiée dans le dépôt : seuls les liens et ce qu'on en retient.

## Méthode et limites
- **Mobbin** : indisponible (plan payant). Remplacé par les pages publiques de RaceChrono et RaceBox, les Human Interface Guidelines d'Apple, et les captures de références que Muzli indexe (ouvertes, jamais enregistrées dans le dépôt).
- **Muzli Free** : une seule séance de 2 h, démarrée le 2026-11-30. Requêtes passées (toutes dans la même séance) : `get_references` (sports telemetry app : live timing, session detail, lap comparison, activity feed), `search_designs` ui × 4 (lap timer racing app ; motorsport telemetry dashboard ; workout activity summary map route stats ; high contrast data app big numbers ; light mode sports stats app editorial), `get_collection` (dashboards), `get_trending`, `get_design` × 2, `find_by_color` (palette actuelle : aucun résultat).
- **Constat** : Muzli n'a presque aucun écran de chrono de karting ou de télémétrie sur mobile. La matière utile est dans l'analytique sportive (tennis, football, padel), les widgets F1 et les tableaux de bord de contrôle. On en retient des signatures de composition, pas des écrans de chrono.
- Les captures lues (Kairos, Deuce, Paddle Vision) l'ont été via les URL d'image de Muzli, pour y regarder la composition. Les couleurs de marque (orange Strava, rouge COROS) ne sont reprises nulle part.

## Références

### Références retenues comme points de départ
| # | Référence | Auteur | Lien | Ce qu'on en retient |
|---|---|---|---|---|
| R1 | Kairos — Tournament Analytics Dashboard (2026-08) | Orbix Studio | https://www.orbix.studio/ · fiche Muzli : https://muz.li/ (slug `kairos-tournament-analytics-dashboard-ui-design-2`) | Des **jauges segmentées** (barres de graduations lumineuses) à la place de barres pleines : la donnée se lit comme un voyant d'instrument, sur des panneaux de verre sombres autour d'un objet central. |
| R2 | Deuce — Tennis Analytics (dashboard et app mobile, 2026-08/09) | Orbix Studio | https://www.orbix.studio/ | Le **lieu au centre, la donnée autour** (le court, ici le circuit) ; thème clair doux ; barre d'onglets flottante en pilule ; comparaison à deux colonnes (joueur A / B) lisible d'un coup d'œil. |
| R3 | Paddle Vision — Sports Match Analytics App (2026-09) | Wavespace Agency (https://dribbble.com/shots/27749555-Paddle-Vision-Sports-Match-Analytics-App-Design) | idem | Un **rapport de session** en tuiles de chiffres-clés (durée, nombre de coups, distance), une légende en pastilles filtrantes sous la carte de points, un indicateur en dégradé avec curseur. |
| R4 | RaceChrono (app et site) | RaceChrono Oy | https://www.racechrono.com/ | La référence du métier : analyse avec graphes, carte et vidéo **synchronisés**, delta prédictif, tours avec secteurs et tour optimal. À garder : la densité et la synchronisation. À éviter : une interface d'outil de données, peu soignée. |
| R5 | RaceBox (matériel et app) | RaceBox | https://www.racebox.pro/ | Le standard à égaler : « la façon la plus simple de mesurer », 25 Hz, précision au centième. Promesse d'**usage simple** malgré la précision. |
| R6 | Live Activities — Human Interface Guidelines | Apple | https://developer.apple.com/design/human-interface-guidelines/live-activities | Quatre présentations (compact, minimal, étendue, écran verrouillé) : une information glanceable doit tenir en une ligne et en un chiffre. Utile pour l'écran Live et d'éventuels widgets. |
| R7 | Box Box Club — F1 widgets, news and schedule (écrans Mobbin) | éditeur de l'app | https://mobbin.com/explore/screens/27896774-ee75-49d7-846b-6c8873ecbad0 | Un langage visuel de **sport automobile** sans rouge de marque : fond presque noir, accents jaune sable et turquoise, composants sobres (segmented control, accordéon, bottom sheet). |

### Références secondaires (une idée chacune)
| Référence | Auteur | Lien | Ce qu'on en retient |
|---|---|---|---|
| Sports Tracker — Run Bike Hike (App Store, screensdesign) | Sports Tracking Technologies | https://screensdesign.com/apps/sports-tracker-run-bike-hike/ | Un écran de démarrage minimal : le logo seul, à froid. Rappel que l'écran de lancement ne doit rien afficher d'autre. |
| Live Activities — Oura (Mobbin) | Oura | https://mobbin.com/explore/screens/1e3c0935-bc5d-447e-b230-e25ae8f3c398 | Un chiffre, une unité, un état, sur fond sombre : la mesure en direct la plus lisible possible. |
| Live Activities — Lyft (Mobbin) | Lyft | https://mobbin.com/explore/screens/1e3a6d14-c1be-4da9-957c-898a4902c682 | Un état d'avancement en barre sur l'écran verrouillé (utile pour « tour en cours »). |
| Map Pin — komoot (Mobbin) | komoot | https://mobbin.com/explore/screens/04caec69-677e-4df0-8680-546c6d07710f | Épingle de carte à fort contraste sur fond clair ; repère de départ / d'arrivée. |
| Fitness Performance Dashboard | Sujon Hossain (https://me.muz.li/sujon_co) | https://www.oripio.com/ | Un tableau de performance lisible en sombre : un chiffre dominant par tuile, tendance en petit à côté. |
| Pulse Pod — Smart Private Gym Dashboard | Shohan Khan | https://dribbble.com/shots/27834240-Pulse-Pod-Smart-Private-Gym-Dashboard | Surfaces anthracite sans bleu, accent discret : un sombre « neutre » sans dominante. |
| Sports Card — Dark & Light Mode Interaction | Seative Digital | https://dribbble.com/shots/27579263-Sports-Card-Dark-Light-Mode-Interaction | Le passage clair ↔ sombre comme micro-interaction soignée (carte qui change de surface). |
| Cargora — Cargo Fleet Management Dashboard | Seative Digital | https://dribbble.com/shots/27827608-Cargora-Cargo-Fleet-Management-Dashboard | Teal sur sombre profond, cartes à bords fins : preuve qu'un cyan fonctionne en instrument (garde de ne pas retomber dans le « néon sur noir » par défaut). |

### Tendances de la semaine sur Muzli (lues, non retenues)
`get_trending` (période : semaine) remonte surtout des sites d'agences et de portfolios (beige chaud, serif, accent terracotta, ou bleu électrique saturé). Ce sont les looks « par défaut » des outils d'IA et du design web récent ; aucun ne sert un instrument de mesure. On les évite : pas de fond crème avec titre serif et accent terracotta, pas de dégradé violet sur blanc.

## 10 principes pour une app de chrono de karting

1. **Un chiffre, un regard.** À 60 km/h dans un virage, le pilote ne lit qu'un nombre et son signe. Sur Live, tout le reste est secondaire et peut disparaître. (R6, RaceBox)
2. **Le delta est le héros, le temps est le contexte.** Plus rapide / plus lent vaut plus qu'un chronomètre qui défile : le delta est le plus gros élément, le temps au tour le suit. (R4)
3. **Le signe et la flèche portent le sens, la couleur le confirme.** Vert / rouge sont réservés à « plus rapide » / « plus lent » ; jamais seuls (un pilote daltonien doit lire `−0,214 ▲`). (existant, à garder)
4. **Les chiffres ne bougent pas.** Chiffres tabulaires partout, largeur fixe pour tout nombre qui se met à jour, pas de saut de mise en page quand `9,99` devient `10,01`. (R4)
5. **Sombre pour la piste, clair pour le paddock.** Live est toujours sombre (soleil, casque, OLED) ; les autres écrans suivent le thème. Le clair doit être de vrai travail, pas une inversion. (existant)
6. **Le circuit est un personnage.** Le tracé GPS est l'objet central de l'analyse : les données s'organisent autour de lui, comme le court autour des stats dans Deuce. (R2)
7. **La densité par couches.** Une carte = un chiffre dominant + trois chiffres de contexte ; le détail s'ouvre d'un geste (feuille, accordéon). Pas de tableau de bord à vingt tuiles. (R1, R3, R4)
8. **Graphes, carte et tour sélectionné restent synchronisés.** Toucher un point du graphe place le curseur sur la carte et le delta : la lecture croisée est le cœur de l'analyse. (R4)
9. **Gestes à gants et à une main.** Cibles d'au moins 44 pt sur tous les écrans, 64 pt sur Live ; une seule action principale par écran ; pas de geste caché en piste. (existant)
10. **Le mouvement sert l'information.** Un clignotement de ligne d'arrivée, une barre de delta qui glisse, un tracé qui se dessine ; rien d'autre. Réduit ou supprimé quand « réduire les animations » est actif. (existant)

## Ce qu'on évite (constats de la recherche)
- L'interface d'« outil de données » d'RaceChrono : dense, sans hiérarchie, pas de thème clair soigné.
- Le néon sur noir générique et les dégradés violets des tableaux de bord de démonstration.
- Les couleurs de marque d'applis de sport (orange Strava, rouge COROS…) : on ne les reprend pas.
- Tout ce qui ressemble à la RaceBox : pas de nom ni de motif repris (voir `CLAUDE.md` du projet).
