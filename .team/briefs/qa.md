# Brief — agent `qa` (qualité)

Worktree : `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-qa` · branche `rebuild-qa`.
Lis d'abord `.team/briefs/_common.md`.

## Rôle
Garantir la qualité de `rebuild` : tests E2E Maestro, revue des diffs fusionnés, perfs, accessibilité, chasse aux bugs. Tu ne corriges pas le code des autres : tu **signales** dans `.team/BUGS.md` (le lead dispatche), sauf correctifs triviaux dans les tests.

## Périmètre
- Possède : `app/.maestro/**`, `docs/QA.md`, `.team/BUGS.md` (ajout de lignes), et tu peux **ajouter** des fichiers de test `*.test.ts(x)` n'importe où (sans modifier le code testé).
- Ne touche pas : code de production.

## Avant de commencer
Ta branche part de l'état intégré courant de `rebuild` (le lead l'a mise à jour). Lis `app/src/features/TEST_IDS.md` s'il existe, les routes `app/src/app/`, et le lien profond du simulateur (`chronokart://simulator?autostart=1&speed=4`).

## À faire
1. **Maestro** (`app/.maestro/`, `appId: io.github.kidofdev.chronokart`) — flows robustes basés sur les `testID`, sans délais fixes (`extendedWaitUntil`) :
   - `onboarding.yaml` (premier lancement, écrans de permissions, refus puis acceptation),
   - `track-create.yaml` (créer un circuit sur la carte : ligne + 2 secteurs, enregistrer),
   - `simulated-session.yaml` (lancer le simulateur ×4, attendre ≥ 3 tours, vérifier delta/meilleur tour, terminer par appui long, résumé),
   - `analysis.yaml` (ouvrir la session, graphe, carte, comparer deux tours),
   - `export.yaml` (export CSV et GPX → feuille de partage),
   - `screenshots.yaml` (captures des stores en FR et EN, sombre : Live paysage, résumé, détail session, comparaison, circuits, partage) → `store/screenshots/<lang>/`.
   - `config.yaml` + `README.md` (comment lancer localement et en CI). Maestro et l'émulateur ne sont pas disponibles sur cette machine : valide la syntaxe YAML et la cohérence avec les testID réels du code (script Node `app/.maestro/check-testids.mjs` qui vérifie que chaque `id:` utilisé existe dans `app/src`) — ce script doit passer.
2. **Revue de code** de l'état intégré : bugs de logique, fuites (abonnements non désabonnés, timers, listeners BLE, `watchPositionAsync`), re-rendus par frame sur l'écran Live, textes en dur non traduits (script `scripts/check-i18n.mjs` : clés FR = clés EN pour chaque namespace, et recherche de chaînes JSX littérales), contrastes et labels d'accessibilité, cibles < 44 pt, permissions demandées sans écran d'explication, secrets éventuels.
3. **Tests supplémentaires** : scénarios d'intégration Jest qui branchent `ReplayGpsProvider` → `LocationHub` → `TimingEngine` sur la fixture 25 Hz (si fusionnée) et vérifient les tours ; test de 30 min simulées (fuite mémoire : taille des structures bornée) ; tests des exports (CSV/GPX valides, re-import identique).
4. **Perf** : vérifie par lecture de code et tests que l'écran Live n'appelle pas `setState` à chaque fix/frame (le chrono passe par une shared value), et que l'écriture en base est groupée.
5. `.team/BUGS.md` : une ligne par bug `- [ ] [gravité: bloquant|majeur|mineur] [propriétaire: design|timing|hardware|app|release] fichier:ligne — description — repro/attendu`.
6. `docs/QA.md` : stratégie de test, comment lancer chaque suite, couverture actuelle, résultat de la revue, checklist manuelle sur appareil réel (piste) pour l'utilisateur.

## Critères de fin
- Flows Maestro écrits + `check-testids.mjs` et `check-i18n.mjs` passent (ou leurs échecs sont tous reportés dans BUGS.md).
- Revue complète faite, bugs consignés avec gravité et propriétaire. Tests ajoutés verts (`cd app && npx jest`, et paquets).
- Tout commité sur `rebuild-qa`. Rapport final : liste des bugs bloquants/majeurs.
