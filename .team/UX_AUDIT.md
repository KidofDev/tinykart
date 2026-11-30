# Audit UX — mission « improve » (2026-11-30)

Méthode : lecture de tout le code des écrans (`app/src/features/**`), puis parcours réel de l'app en
mode simulateur. Le build web de l'app tourne avec les shims natifs dans un navigateur Edge piloté,
au format téléphone 390×844, puis 844×390 pour le Live. Captures « avant » :
`scratchpad/audit-before/*.png`, reprises dans `IMPROVE_REPORT.md`.

Légende de priorité : **P0** bloque l'objectif de la mission, **P1** friction forte, **P2** confort.

## Vue d'ensemble

| Écran | Action principale | Taps depuis l'ouverture | Verdict |
|---|---|---|---|
| Piste (accueil) | Démarrer | 1, ou 2 si la boîte d'explication GPS s'affiche | ✅ objectif « 2 taps max » déjà tenu ; écran pauvre en guidage |
| Onboarding | Finir le premier lancement | 7 à 9 | ❌ pas de compte, pas de profil, ni matériel, ni circuit, ni tour d'essai ; non reprenable, non relançable |
| Live | Rouler / arrêter (appui long 1,2 s) | — | ✅ lisible ; aide « maintiens pour arrêter » seulement après un tap raté |
| Fin de session | Revenir à la piste ou au détail | 1 | ⚠️ formulaire de réglages très long en plein milieu, deux sorties concurrentes |
| Sessions | Ouvrir une session | 1 | ⚠️ pas de squelette, pas de tirer-pour-rafraîchir, l'import est perdu en bas |
| Détail de session | Analyser un tour | 1 + défilement | ⚠️ page unique très longue, actions tout en bas, suppression par boîte de dialogue |
| Circuits | Ouvrir ou créer un circuit | 1 | ⚠️ l'état vide n'a pas d'action, le bouton « Créer » est au-dessus du vide |
| Réglages | — | — | ⚠️ 10 sections à plat, réglages avancés mélangés au simple, pas de compte, pas de « revoir l'intro » |
| KartBox | Appairer | 2 (Réglages → KartBox → Rechercher) | ⚠️ jargon (DFU, iTOW, masque GNSS), pas d'appairage guidé |

## Détail par écran

### Piste (`features/home/HomeScreen.tsx`)
- Taps pour démarrer : **1**. Si la localisation n'est jamais demandée, une boîte d'explication s'ajoute : **2**.
- P1 — Le titre « Chrono Karting » occupe le haut de l'écran sans rien dire. La carte « Source »
  passe avant le circuit et parle de technique (« Source : GPS du téléphone ») avant de parler de l'intention.
- P1 — La puce « Détection auto » n'est pas comprise sans lire la légende. Il n'y a aucun signe que
  le GPS est prêt avant d'appuyer sur Démarrer.
- P1 — Premier lancement : rien n'explique quoi faire, et le simulateur, meilleur moyen de découvrir,
  est relégué en bas comme une ligne de liste.
- P2 — Pas de salutation ni de profil ; la dernière session n'apparaît que s'il y en a une, sans
  « record sur ce circuit ».
- P2 — Le bouton Démarrer est en haut du contenu, pas dans la zone du pouce.

### Onboarding (`features/onboarding/OnboardingScreen.tsx`)
- Taps jusqu'à l'accueil : 3 slides, source, localisation, écran éteint, et parfois arrière-plan et Bluetooth (7 à 9).
- **P0** — Il manque le compte, le profil pilote, l'appairage guidé, le circuit, le tour d'essai et
  le récapitulatif (mission : 8 étapes).
- **P0** — L'état vit dans un `useState` : si l'app est fermée en cours, tout recommence.
- **P0** — Le parcours n'est pas relançable depuis les Réglages, et il n'existe pas de « Quoi de neuf »
  pour les utilisateurs existants.
- P1 — La progression n'est indiquée que sur les 3 slides. On ne sait pas combien d'étapes restent.
- P1 — L'option « Je verrai plus tard » utilise l'icône chevron : on la prend pour un lien.
- P1 — Après un refus de permission, le message `onboarding-note` reste affiché en haut de toutes
  les étapes suivantes, et il n'y a pas de bouton vers les réglages système.
- P2 — Les illustrations sont des icônes statiques, sans animation.

### Live (`features/live/LiveScreen.tsx`)
- P1 — L'appui long de 1,2 s pour arrêter n'est expliqué qu'après un tap simple. Il faut une aide
  contextuelle affichée une seule fois.
- P1 — Les bandeaux d'état sont clairs (cause + action : « sors du stand… »), mais au premier passage
  le pilote ne sait pas ce que sont l'écart, le prédit et le secteur. Le tour d'essai guidé doit l'expliquer.
- P2 — Le flash au franchissement est accent ou violet, pas vert/rouge selon le delta comme le demande la mission.
- P2 — Aucune célébration distincte du nouveau meilleur tour au-delà du flash violet.
- ✅ Le chrono tourne sur le thread UI (`useRunningClock`), c'est à préserver.

### Fin de session (`features/sessions/SummaryScreen.tsx`)
- P1 — Le formulaire de réglages (pressions, gomme, pignon, météo, notes) est affiché en entier sous
  le résumé, ce qui donne un écran de 3 hauteurs. Il faut le rendre facultatif et repliable
  (divulgation progressive).
- P1 — Deux sorties : « Enregistrer et voir le détail » (primaire) et « Terminer » (ghost). Celle
  qu'on attend après une session, voir l'analyse, est mêlée à l'enregistrement des réglages.
- P1 — La rangée de métriques déborde horizontalement sur un téléphone de 360-390 pt (capture
  `12-summary.png` : « RÉGUL… » coupé).
- P2 — Les chiffres apparaissent sans animation et le record n'est pas mis en valeur au-delà de la couleur.

### Sessions (`features/sessions/SessionsScreen.tsx`)
- P1 — Pendant le chargement, rien ne s'affiche (pas de squelette).
- P1 — Pas de tirer-pour-rafraîchir. L'import est en bas de liste et disparaît sous 20 sessions.
- P2 — L'action de l'état vide, « Démarrer », ramène à l'accueil au lieu de lancer une session.
  L'état vide devrait aussi proposer le simulateur.

### Détail de session (`features/sessions/SessionDetailScreen.tsx`)
- P1 — Une seule colonne très longue : tours, vitesse, carte, adhérence, réglages, puis actions.
  Partager, exporter et renommer sont tout en bas.
- P1 — La suppression passe par `Alert` de confirmation. La mission demande un toast « Annuler ».
- P1 — On change de tour en tapant dans la liste puis en remontant aux graphes ; pas de glissement
  entre les tours.
- P2 — Le tracé n'est pas animé à l'ouverture.

### Circuits (`features/tracks/*`)
- P1 — L'état vide « Aucun circuit » n'a pas de bouton, et le bouton « Créer » est placé au-dessus de lui.
- P1 — La suppression d'un circuit se fait par `Alert`.
- P2 — Pas de squelette.
- P2 — L'éditeur de circuit est sans guide (« tape deux points pour la ligne ») tant qu'on n'a pas lu la légende.

### Réglages (`features/settings/SettingsScreen.tsx`)
- P1 — 10 sections à plat. Le chrono avancé (tour mini, précision max, delta contre) côtoie le thème.
  Il faut un groupe « Avancé » replié.
- **P0** — Il n'y a pas de section Compte (connexion, synchro, déconnexion, suppression du compte,
  export de mes données), ni de « Revoir la présentation ».
- P2 — « Tout effacer » reste en boîte de confirmation, ce qui est justifié car c'est irréversible et global.

### KartBox (`features/settings/KartBoxScreen.tsx`)
- P1 — L'appairage est une liste brute de scan. Il manque le guidage « allume, approche, détecté,
  connecté, batterie » et l'animation d'ondes.
- P2 — Le jargon (DFU, masque GNSS) est visible d'emblée ; il faut le replier sous « Avancé ».

### Transverse
- P1 — **États de chargement** : `loading ? null` partout (Résumé, Détail, Circuits), donc écran
  vide pendant la lecture SQLite.
- P1 — **Suppressions** par `Alert` (session, circuit, kart). À remplacer par une suppression
  immédiate plus un toast « Annuler ».
- P1 — **Aides contextuelles** : aucune. Il en faut une, affichée une seule fois et désactivable,
  pour Démarrer, l'arrêt Live, la sélection de tour et la création de circuit.
- P1 — **Motion** : seules les durées existent (`tokens.durations`). Il n'y a ni système de
  composants, ni entrée en cascade, ni boutons qui réagissent à l'appui en échelle, ni
  `useReducedMotion` centralisé.
- P2 — Il n'y a pas de toast global (nécessaire pour annuler, pour la synchro, pour les erreurs douces).
- ✅ Les textes d'erreur sont déjà humains (cause + solution) et le FR/EN est complet. Le contrôle
  `npm run check:i18n` est à garder.

## Tâches priorisées → `.team/PROGRESS.md`
