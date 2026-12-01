# Trois directions artistiques — Chrono Karting

Date : 2026-11-30. Références : voir `.design/RESEARCH.md` (R1…R7).

## Règles communes aux trois directions
- **Rouge / vert** : réservés à « plus lent » / « plus rapide ». On garde les valeurs actuelles : sombre `slower #FF6B5E`, `faster #34D399` ; clair `slower #C2261D`, `faster #08713F`. Personal best : violet (sombre `#C29BFF`, clair `#6A3BD0`). Aucune direction n'utilise rouge, vert ou violet comme accent.
- Aucune couleur de marque (orange Strava, rouge COROS…), ni nom ni motif de RaceBox.
- Chiffres **tabulaires** partout, Live **toujours sombre** (`liveColors`).
- Contrastes WCAG 2.x calculés par script (formule de luminance relative) : texte / fond ≥ 4,5 ; grands chiffres et éléments d'interface ≥ 3. Toutes les valeurs ci-dessous sont des mesures, pas des estimations.
- Échelle de vitesse (bleu → jaune, monotone en luminance, sûre en daltonisme) et secteurs (Okabe-Ito) : on garde `speedScale*` et `sectors` actuels dans les trois directions ; seule leur teinte de fond change.

---

## Direction A — « Cockpit »

**Intention.** Un instrument de bord : panneaux de verre sombres autour d'un objet central (le tracé), et des jauges segmentées qui se lisent comme des voyants. Le sombre est le thème d'origine, le clair est un « cockpit de jour » à fort contraste.

**Références sources.** R1 Kairos (Orbix Studio) — la jauge segmentée en graduations ; R7 Box Box Club — le sombre automobile et ses composants sobres ; R6 Apple Live Activities — une information, une ligne.
**La signature empruntée.** De Kairos : la barre faite de graduations, utilisée comme unité de lecture (batterie, signal GPS, progression d'un tour, delta). Elle a un sens ici : le pilote lit déjà des barres de tours sur un afficheur de kart ; la graduation donne une échelle sans chiffre.

### Palette
| Rôle | Sombre | Clair |
|---|---|---|
| Fond `bg` | `#070B14` | `#EEF2FA` |
| Surface (carte) | `#0F1626` | `#FFFFFF` |
| Surface alternative | `#17203A` | `#E2E8F5` |
| Bordure | `#26324F` | `#C5CFE4` |
| Texte | `#EEF3FF` | `#0A1226` |
| Texte atténué | `#9FB0D0` | `#4A5878` |
| Texte très atténué (grands chiffres, parties d'interface) | `#7083A8` | `#6A7898` |
| Accent (« bleu cockpit ») | `#5B9BFF` | `#1650C8` |
| Texte sur accent | `#04112B` | `#FFFFFF` |
| Accent doux (fond) | `#5B9BFF29` | `#1650C81F` |

**Contrastes mesurés** (sombre / clair) : texte/fond 17,71 / 16,60 · texte/surface 16,25 / 18,63 · texte/surface alt. 14,49 / 15,16 · atténué/fond 8,99 / 6,33 · atténué/surface 8,25 / 7,10 · atténué/surface alt. 7,36 / 5,78 · très atténué/fond 5,16 / 3,94 (≥ 3 : grands chiffres seulement) · accent/fond 7,10 / 6,21 · accent/surface 6,52 / 6,96 · texte sur accent 6,76 / 6,96 · faster/surface 9,39 / 6,10 · slower/surface 6,46 / 5,85 · personal best/surface 8,10 / 6,67. Tout passe.

### Typographie
- Titres et chiffres : **Barlow Condensed** (600/700), chiffres tabulaires. Corps : **Inter** (400/600). Repères : **JetBrains Mono**. (On garde le trio actuel : c'est ce qui lit le mieux en paysage.)
- Chiffres géants : approchés de l'instrument, `letter-spacing` +0,02 em en grand corps, jamais de ligature.

### Icônes, cartes, graphes
- **Icônes** : trait 1,75 px, coins carrés (terminaisons plates), grille 24 px, aucune forme remplie sauf état actif. Style « voyant » : un point lumineux indique l'état.
- **Cartes** : rayon 12, bordure 1 px `border`, léger dégradé vertical `surface → surface alt` de 4 % ; l'objet central (tracé) en pleine largeur sans bordure.
- **Graphes** : courbe 2 px, remplissage sous la courbe à 12 %, grille horizontale tiretée à 8 % ; delta en barre segmentée (une graduation par 0,05 s) ; curseur vertical fin avec bulle.
- **Jauges** : toujours segmentées (16 graduations), états allumé / éteint par luminosité, jamais par couleur seule.

### Mouvement
« Les voyants s'allument » : les graduations d'une jauge s'allument de gauche à droite en 180 ms, 12 ms de décalage entre graduations ; le tracé GPS se dessine à la vitesse du kart rejouée à ×20. Réduit : jauge pleine d'un coup, tracé affiché d'emblée.

---

## Direction B — « Paddock »

**Intention.** Une feuille de chrono papier, soignée : thème clair d'abord (le paddock en plein soleil), encre noire, surfaces douces, un seul jaune surligneur pour le meilleur tour. Le sombre est une version nuit chaude de la même feuille, pas un thème différent.

**Références sources.** R2 Deuce (Orbix Studio) — le lieu au centre, la donnée autour, le clair doux et la barre d'onglets flottante ; R4 RaceChrono — la feuille de tours avec secteurs ; Fitness Performance Dashboard (Sujon Hossain) — un chiffre dominant par tuile.
**La signature empruntée.** De Deuce : la comparaison à **deux colonnes symétriques** avec la barre de proportion entre elles, appliquée à « tour A / tour B » (écran Comparaison) et « session / record ». Elle a un sens : comparer deux tours, c'est le geste central de l'analyse.

### Palette
| Rôle | Clair | Sombre |
|---|---|---|
| Fond `bg` | `#F2EFE9` | `#14130F` |
| Surface (carte) | `#FBFAF7` | `#1D1B16` |
| Surface alternative | `#E8E4DB` | `#28251E` |
| Bordure | `#D2CCBF` | `#3A362C` |
| Texte (encre) | `#17150F` | `#F4F1E8` |
| Texte atténué | `#5C574B` | `#A8A291` |
| Texte très atténué (grands chiffres, parties d'interface) | `#7C7667` | `#7C7767` |
| Accent (« surligneur ») | `#F2C200` | `#FFD21F` |
| Texte sur accent (encre) | `#17150F` | `#17150F` |
| Accent comme texte ou icône | `#17150F` (l'encre : le jaune n'est jamais un texte sur clair) | `#FFD21F` |

**Contrastes mesurés** (clair / sombre) : texte/fond 15,90 / 16,46 · texte/surface 17,49 / 15,23 · texte/surface alt. 14,39 / 13,54 · atténué/fond 6,27 / 7,30 · atténué/surface 6,89 / 6,75 · atténué/surface alt. 5,67 / 6,00 · très atténué/fond 3,94 / 4,15 (≥ 3 : grands chiffres seulement) · texte sur accent 10,86 / 12,59 · accent/fond (sombre) 12,83 · accent/surface (sombre) 11,87 · faster/surface 5,84 / 8,95 · slower/surface 5,61 / 6,16 · personal best/surface 6,39 / 7,72.
**Point d'attention.** Le jaune `#F2C200` sur le fond clair ne fait que 1,46 : il n'est utilisé que comme **remplissage derrière un texte d'encre** (10,86), jamais comme texte ni comme trait seul. Une pastille jaune porte donc toujours une bordure encre de 1,5 px ou un libellé, de sorte que l'élément reste identifiable à ≥ 3 (critère WCAG 1.4.11).

### Typographie
- Titres : **Barlow Condensed** 700 en capitales pour les titres de section (« feuille de chrono »). Chiffres : **JetBrains Mono** 500, tabulaires, pour tous les temps (tour, secteur, delta) : le caractère à chasse fixe se lit comme une colonne d'un relevé. Corps : **Inter**.
- Variante sans police à charger : titres en système condensé (`ui-sans-serif`, graisse 800) si les polices ne chargent pas.

### Icônes, cartes, graphes
- **Icônes** : trait 2 px, coins arrondis (terminaisons rondes), grille 24 px, remplies quand actives (« tampon »).
- **Cartes** : rayon 20, pas de bordure en clair (ombre diffuse d'élévation 1), bordure 1 px en sombre ; un filet d'encre de 2 px en tête de carte pour la hiérarchie.
- **Graphes** : trait 2,5 px d'encre, points de données pleins pour le meilleur tour (rond jaune + bord encre) ; grille absente, repères de secteur en légères bandes alternées ; delta en barre pleine à deux colonnes autour de zéro.
- **Barre d'onglets** : pilule flottante (clin d'œil à Deuce), icône + libellé, 56 pt.

### Mouvement
« On tamponne » : un nouveau meilleur tour fait un léger tampon (échelle 1,06 → 1, 220 ms) sur la ligne de la feuille, le surligneur jaune se dessine de gauche à droite en 300 ms. Les listes se déplacent d'un cran (translation 8 px + fondu). Réduit : surlignage affiché d'emblée, pas de translation.

---

## Direction C — « Laboratoire »

**Intention.** Une table de télémétrie : le tracé du circuit en grand, découpé en secteurs colorés, et un rapport de session en tuiles de chiffres. Le ton est analytique, un peu technique, avec un accent rose vif qui n'est ni rouge ni vert ni violet.

**Références sources.** R3 Paddle Vision (Wavespace Agency) — le rapport de session en tuiles de chiffres-clés, la légende en pastilles filtrantes, l'indicateur en dégradé ; R4 RaceChrono — graphes, carte et tour sélectionné synchronisés ; Cargora (Seative Digital) — bords fins sur sombre profond.
**La signature empruntée.** De Paddle Vision : la **légende en pastilles qui filtre** la carte. Ici, les pastilles (tour 1, tour 2, secteur 1, 2, 3 ; vitesse / delta / G) allument et éteignent les couches du tracé et des graphes : un seul écran d'analyse, quatre lectures. Elle a un sens : l'analyse se fait en superposant des calques, pas en changeant d'écran.

### Palette
| Rôle | Sombre | Clair |
|---|---|---|
| Fond `bg` | `#0D0F0E` | `#F3F5F4` |
| Surface (carte) | `#161A18` | `#FFFFFF` |
| Surface alternative | `#1F2421` | `#E6EAE8` |
| Bordure | `#303733` | `#CDD4D0` |
| Texte | `#F2F5F3` | `#0D0F0E` |
| Texte atténué | `#A3ADA8` | `#4E5853` |
| Texte très atténué (grands chiffres, parties d'interface) | `#76807B` | `#6F7A75` |
| Accent (« rose télémétrie ») | `#FF5C9A` | `#B01E5E` |
| Texte sur accent | `#2A0516` | `#FFFFFF` |
| Accent doux (fond) | `#FF5C9A29` | `#B01E5E1F` |

**Contrastes mesurés** (sombre / clair) : texte/fond 17,52 / 17,57 · texte/surface 16,01 / 19,23 · texte/surface alt. 14,36 / 15,84 · atténué/fond 8,34 / 6,74 · atténué/surface 7,61 / 7,38 · atténué/surface alt. 6,83 / 6,08 · très atténué/fond 4,71 / 4,07 (≥ 3 : grands chiffres seulement) · accent/fond 6,64 / 6,01 · accent/surface 6,07 / 6,58 · texte sur accent 6,41 / 6,58 · faster/surface 9,14 / 6,10 · slower/surface 6,29 / 5,85 · personal best/surface 7,89 / 6,67.
**Point d'attention.** Rose et rouge « plus lent » sont voisins en teinte. Règle : l'accent rose ne sert jamais pour un delta ni un écart de temps, qui portent toujours un signe et une flèche ; le rose reste réservé aux commandes (boutons, sélection, curseur, pastille active).

### Typographie
- Titres : **Space Grotesk** (Google Fonts) 600, un peu géométrique, d'allure « laboratoire ». Chiffres : **Barlow Condensed** 600/700 tabulaires (conservé : lisible en grand corps). Corps : **Inter**. Repères et tables : **JetBrains Mono**.

### Icônes, cartes, graphes
- **Icônes** : trait 1,5 px, grille 20 px, inspiration schéma technique ; pastilles circulaires de 8 px comme légende.
- **Cartes** : rayon 6 (plus anguleuses que A et B), bordure 1 px, titre de carte en capitales 12 px espacées.
- **Graphes** : une couche par pastille de légende ; couleurs des **secteurs** (Okabe-Ito actuelles) pour les tronçons du tracé, deux tons de gris pour les tours de comparaison ; grille tiretée, repères de secteur en pointillé vertical.
- **Tracé** : très grand, occupe 60 % de la hauteur de l'écran de détail ; épaisseur 4 px, extrémités rondes ; épingle de ligne d'arrivée à damier minimal.

### Mouvement
« Les couches se superposent » : allumer une pastille fait apparaître sa couche en fondu de 200 ms avec un balayage de gauche à droite sur 400 ms ; le curseur se déplace à vitesse constante. Réduit : couches affichées d'emblée, pas de balayage.

---

## Synthèse (pour le choix de l'architect)
| | A Cockpit | B Paddock | C Laboratoire |
|---|---|---|---|
| Thème de départ | sombre | clair | sombre |
| Accent | bleu cockpit | jaune surligneur + encre | rose télémétrie |
| Signature | jauges segmentées | comparaison symétrique à deux colonnes | légende-filtre sur les couches |
| Ressenti | instrument | feuille de chrono | table de télémétrie |
| Coût d'implémentation | moyen (jauge segmentée à créer) | faible (surfaces, typo) à moyen (comparaison à deux colonnes) | élevé (calques filtrables, tracé en grand) |
| Risque principal | « néon sur noir » si l'on abuse du halo | jaune illisible comme texte en clair | rose proche du rouge « plus lent » |
| Continuité avec l'existant | forte (le cyan devient un bleu) | faible (change tout) | moyenne |

Recommandation de research (non engageante) : A si l'on veut minimiser le risque et garder l'identité sombre actuelle ; B si l'on veut marquer une vraie rupture et soigner le thème clair ; C si l'analyse est le cœur de la valeur.
