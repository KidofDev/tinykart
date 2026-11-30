# Écrans et états à redessiner (clair + sombre, téléphone ; Live en paysage)

| # | Écran | Route / fichier | États |
|---|---|---|---|
| S01 | Onboarding (8 étapes) | `app/onboarding.tsx`, `features/onboarding` | chaque étape, passer, reprise |
| S02 | Compte : connexion / création | `app/account/index.tsx`, `features/auth` | e-mail, Google, Apple (iOS), erreur, chargement |
| S03 | Compte : mot de passe oublié / rappel | `app/account/reset.tsx`, `callback.tsx` | envoyé, lien invalide |
| S04 | Import des sessions locales | `app/account/import.tsx` | en cours (animé), fini |
| S05 | Accueil | `app/(tabs)/index.tsx`, `features/home` | premier lancement, GPS faible / bon, KartBox connectée |
| S06 | Sessions (fil d'activité) | `app/(tabs)/sessions.tsx` | vide, squelette, liste, tirer pour rafraîchir |
| S07 | Live (paysage) | `app/live.tsx`, `features/live` | attente de la ligne, tour en cours, plus rapide, plus lent, meilleur tour |
| S08 | Résumé de fin de session | `app/summary/[id].tsx` | réglages repliés, « Voir l'analyse » |
| S09 | Détail de session | `app/session/[id]/index.tsx` | squelette, tours, graphes vitesse / delta / G, carte |
| S10 | Comparaison de tours | `app/session/[id]/compare.tsx` | 2 tours superposés |
| S11 | Carte et tracé | `features/map` (TrackMap, TraceThumbnail) | tracé qui se dessine, secteurs |
| S12 | Circuits : liste | `app/(tabs)/tracks.tsx` | vide, liste |
| S13 | Circuit : détail / création / éditeur de ligne | `app/track/[id].tsx`, `app/track/edit.tsx` | placement à pied, en roulant |
| S14 | KartBox : appairage | `app/kartbox.tsx` | recherche (ondes), trouvée, connectée, batterie, erreur |
| S15 | Profil et progression | profil pilote (`features/settings`) | progression, records |
| S16 | Réglages | `app/(tabs)/settings.tsx` | simple / avancé, section Compte |
| S17 | Karts | `app/karts.tsx` | vide, liste |
| S18 | Simulateur | `app/simulator.tsx` | — |
| S19 | Permissions (localisation en arrière-plan) | `app/permissions/background.tsx` | — |
| S20 | À propos / Quoi de neuf | `app/about.tsx` + « Quoi de neuf » | — |
| S21 | Image de partage | `design/components/ShareCard.tsx` | story 9:16, carré 1:1 |
| S22 | États transverses | Toast, Sheet, EmptyState, Skeleton, erreurs | — |
| S23 | Captures des stores | `store/screenshots` | FR / EN |
| S24 | Icône d'app et splash | `assets/brand`, `app.json` | iOS, Android adaptative |
