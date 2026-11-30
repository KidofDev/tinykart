# Avancement — mission « improve » (intuitivité, onboarding, comptes, animations)

Branche d'intégration : `improve` (depuis `rebuild`). Branches d'agents : `improve-<rôle>` (git interdit `improve/x` à côté de la branche `improve`).
Mission précédente (« rebuild ») : terminée, voir `FINAL_REPORT.md`.

## Lead
- [x] Phase 0 — audit UX (`.team/UX_AUDIT.md`), captures « avant »
- [x] Phase 1 — contrats `AuthService` / `SyncService` / `OnboardingState` / `PilotProfile` (`app/src/services/contracts.ts`), réglages `profile` / `tipsEnabled` / `tipsSeen` / `whatsNewSeen`
- [x] Phase 1 — schéma Supabase + RLS + `sync_upsert` (LWW) + `delete_my_account` (`supabase/migrations/20261130000000_init.sql`)
- [x] Phase 1 — dépendances installées (supabase-js, google-signin, apple-authentication, secure-store, intent-launcher, fflate), `app.config.ts`, `.env.example`
- [x] Phase 1 — points de jonction : `services/auth`, `services/sync`, `features/auth/AuthPanel` + `AccountSection`, `design/motion` (API + Toast), namespaces i18n `auth` `sync` `tips`
- [x] Phase 2 — briefs `.team/briefs/improve-*.md`, worktrees, lancement des 4 agents (vague 1)
- [x] Intégration vague 1 (onboarding, ux, auth, motion) — `npm run ci` vert : 442 tests app + 34 protocole + 80 timing-core
- [x] Worktrees et branches de la vague 1 supprimés
- [x] Vague 2 : `qa` fusionné (RLS 41 tests, E2E écrits, perf, a11y, 16 mineurs dans BUGS.md)
- [x] `IMPROVE_REPORT.md` (fin accélérée à la demande : les 16 mineurs restent ouverts)

## Tâches priorisées (issues de l'audit)

| # | Prio | Tâche | Agent |
|---|---|---|---|
| 1 | P0 | Onboarding 8 étapes, reprenable, passable, relançable, « Quoi de neuf » | onboarding |
| 2 | P0 | Comptes e-mail / Google / Apple, mot de passe oublié, vérification, déconnexion | auth |
| 3 | P0 | Synchro cloud RLS + file hors ligne + import des sessions locales animé | auth |
| 4 | P0 | Suppression du compte dans l'app + page web de demande de suppression | auth |
| 5 | P0 | Section Compte + « Revoir la présentation » dans Réglages | ux (placement) + auth (contenu) |
| 6 | P1 | Accueil : action principale dans la zone du pouce, état GPS lisible, premier lancement guidé, ≤ 2 taps | ux |
| 7 | P1 | Squelettes de chargement partout (Sessions, Détail, Résumé, Circuits) | ux (+ `Skeleton` de motion) |
| 8 | P1 | Suppressions avec toast « Annuler » (session, circuit, kart) | ux |
| 9 | P1 | Fin de session : réglages repliés, sortie évidente « Voir l'analyse », plus de débordement | ux |
| 10 | P1 | Détail de session : actions en haut, glisser entre les tours | ux |
| 11 | P1 | États vides avec action (Circuits, Sessions → simulateur) | ux |
| 12 | P1 | Réglages : regroupement simple / avancé | ux |
| 13 | P1 | Aides contextuelles une seule fois, désactivables (Démarrer, arrêt Live, choix du tour, éditeur) | ux |
| 14 | P1 | Système de motion + composants + Reduce Motion | motion |
| 15 | P1 | Live : flash vert/rouge selon le delta + haptique, célébration sobre du meilleur tour | motion |
| 16 | P1 | Tracé qui se dessine, chiffres qui défilent, cascade des listes, boutons à l'appui | motion |
| 17 | P1 | KartBox : appairage guidé animé (ondes radio) | onboarding (réutilisé par l'écran KartBox) |
| 18 | P2 | Tirer pour rafraîchir personnalisé (Sessions) | ux + motion |
| 19 | P2 | Jargon KartBox replié sous « Avancé » | ux |

## Agents
| Agent | Branche | Worktree | État |
|---|---|---|---|
| ux | improve-ux | ../tinykart-ux | fusionné — Tip d’arrêt Live et `color` d’AnimatedNumber demandés à motion |
| onboarding | improve-onboarding | ../tinykart-onboarding | fusionné (ec8e9d3) — flows Maestro onboarding à réécrire (qa) |
| auth | improve-auth | — | fusionné |
| motion | improve-motion | — | fusionné |
| qa | improve-qa | — | fusionné |
