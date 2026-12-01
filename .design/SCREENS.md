# Écrans et états à redessiner (clair + sombre, téléphone ; Live en paysage)

| # | Écran | Route / fichier | États | Maquette (`.design/mockups/`) |
|---|---|---|---|---|
| S01 | Onboarding (8 étapes) | `app/onboarding.tsx`, `features/onboarding` | chaque étape, passer, reprise | `demarrage-compte.html#S01` |
| S02 | Compte : connexion / création | `app/account/index.tsx`, `features/auth` | e-mail, Google, Apple (iOS), erreur, chargement | `demarrage-compte.html#S02` |
| S03 | Compte : mot de passe oublié / rappel | `app/account/reset.tsx`, `callback.tsx` | envoyé, lien invalide | `demarrage-compte.html#S03` |
| S04 | Import des sessions locales | `app/account/import.tsx` | en cours (animé), fini | `demarrage-compte.html#S04` |
| S05 | Accueil | `app/(tabs)/index.tsx`, `features/home` | premier lancement, GPS faible / bon, KartBox connectée | `accueil-sessions.html#S05` |
| S06 | Sessions (fil d'activité) | `app/(tabs)/sessions.tsx` | vide, squelette, liste, tirer pour rafraîchir | `accueil-sessions.html#S06` |
| S07 | Live (paysage) | `app/live.tsx`, `features/live` | attente de la ligne, tour en cours, plus rapide, plus lent, meilleur tour | `live.html#S07` |
| S08 | Résumé de fin de session | `app/summary/[id].tsx` | réglages repliés, « Voir l'analyse » | `accueil-sessions.html#S08` |
| S09 | Détail de session | `app/session/[id]/index.tsx` | squelette, tours, graphes vitesse / delta / G, carte | `analyse.html#S09` |
| S10 | Comparaison de tours | `app/session/[id]/compare.tsx` | 2 tours superposés | `analyse.html#S10` |
| S11 | Carte et tracé | `features/map` (TrackMap, TraceThumbnail) | tracé qui se dessine, secteurs | `analyse.html#S11` |
| S12 | Circuits : liste | `app/(tabs)/tracks.tsx` | vide, liste | `circuits-kartbox.html#S12` |
| S13 | Circuit : détail / création / éditeur de ligne | `app/track/[id].tsx`, `app/track/edit.tsx` | placement à pied, en roulant | `circuits-kartbox.html#S13` |
| S14 | KartBox : appairage | `app/kartbox.tsx` | recherche (ondes), trouvée, connectée, batterie, erreur | `circuits-kartbox.html#S14` |
| S15 | Profil et progression | profil pilote (`features/settings`) | progression, records | `reglages.html#S15` |
| S16 | Réglages | `app/(tabs)/settings.tsx` | simple / avancé, section Compte | `reglages.html#S16` |
| S17 | Karts | `app/karts.tsx` | vide, liste | `reglages.html#S17` |
| S18 | Simulateur | `app/simulator.tsx` | — | `reglages.html#S18` |
| S19 | Permissions (localisation en arrière-plan) | `app/permissions/background.tsx` | — | `reglages.html#S19` |
| S20 | À propos / Quoi de neuf | `app/about.tsx` + « Quoi de neuf » | — | `reglages.html#S20` |
| S21 | Image de partage | `design/components/ShareCard.tsx` | story 9:16, carré 1:1 | `partage-stores.html#S21` |
| S22 | États transverses | Toast, Sheet, EmptyState, Skeleton, erreurs | — | `partage-stores.html#S22` |
| S23 | Captures des stores | `store/screenshots` | FR / EN | `store-fr.html · store-en.html` |
| S24 | Icône d'app et splash | `assets/brand`, `app.json` | iOS, Android adaptative | `partage-stores.html#S24` |

Prototype cliquable : `.design/mockups/index.html` · mouvement : `motion.html` · PNG de chaque frame : `.design/mockups/png/<id>-<clair|sombre>.png` (`dark` / `light`), index : `frames.json`.
