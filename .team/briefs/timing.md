# Brief — agent `timing` (moteur de chrono)

Worktree : `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-timing` · branche `rebuild-timing`.
Lis d'abord `.team/briefs/_common.md`.

## Rôle
Implémenter `packages/timing-core/` : moteur de chrono et analyse en **TypeScript pur** (aucune dépendance React / RN / Node-only ; doit tourner dans Hermes). C'est le cœur de l'appli : précision et robustesse priment.

## Périmètre
- Possède : `packages/timing-core/**` sauf `src/types.ts` (lecture seule, contrat du lead).
- Ne touche pas : `app/**`, `packages/kartbox-protocol/**`, `firmware/**`.

## À faire
1. Remplacer **tous** les stubs `todo()` de `src/index.ts` par de vraies implémentations, réparties en modules (`geometry.ts`, `engine.ts`, `tracks.ts`, `analysis.ts`, `clock.ts`, `format.ts`, `simulate.ts`), `index.ts` ne fait que ré-exporter. Les signatures exportées sont figées.
2. Porter la logique validée de `legacy/pwa/index.html` (bloc CORE) : projection locale, intersection de segments, **interpolation temporelle du franchissement** (`t = prev.t + u·(cur.t − prev.t)`), découpe de la distance, delta par interpolation à distance égale, horloge iTOW avec changement de semaine.
3. Étendre :
   - **Secteurs** (`Track.splits`) : même détection de franchissement que la ligne d'arrivée, sans contrainte de sens strict mais dans l'ordre attendu ; secteur manqué → `null` et tour `valid: false`.
   - **Tour théorique**, meilleurs secteurs, événements `sector` avec delta.
   - **Delta prédictif** + `deltaTrend` (pente sur ~1 s) + `predictedMs`.
   - Robustesse : ignorer fixes avec `hAcc > maxHAccM`, fixes dupliqués ou à `t` non croissant, sauts > 2 s (marquer le tour invalide), tours < `minLapMs`, double franchissement dû au bruit GPS près de la ligne (hystérésis : pas de nouveau franchissement dans les `minLapMs`), passage dans le mauvais sens (ignoré).
   - Vitesse manquante → dérivée des fixes.
   - `detectTrack`, `buildTrackFromFixes` (ligne de départ perpendiculaire au cap au point de départ, splits aux tiers de distance par défaut, outline simplifiée à ~1 point / 5 m), `gateFromHeading`.
   - Analyse : `lapTrace` (rééchantillonnage tous les `stepM`, G latéral = v²·courbure ou v·ω, G longitudinal = dv/dt, lissés ; si `imu` fourni, utiliser l'IMU), `compareTraces`, `consistencyScore` (formule de CONTRACTS.md), `sectorLosses` (mode coach), `gpsAccelerations`, `summarizeSession`.
   - `formatLap` / `formatDelta` : exemples exacts de CONTRACTS.md (signe moins U+2212).
   - `simulateSession` : générateur **déterministe** (PRNG à graine) qui suit `track.outline` (ou un ovale autour de la ligne s'il n'y en a pas), vitesse variable réaliste (freinages en virage), bruit gaussien `noiseM`, à `hz` donné. Utilisé par les tests et par le mode simulateur de l'appli.
4. **Fichiers de trace** : fournis dans `packages/timing-core/fixtures/` au moins 2 traces de test réalistes au format JSON `{ track: Track, fixes: GpsFix[] }` : un circuit de karting ~1 km avec 3 secteurs (25 Hz, 8 tours) et la même chose à 1 Hz (téléphone). Génère-les avec `simulateSession` via un script `scripts/make-fixtures.ts` (lançable par `npx tsx`… non installé → écris le script en `.test.ts` « générateur » désactivé, ou en JS exécutable par `node`). Le fichier 25 Hz servira au mode simulateur de l'appli et aux tests E2E : garde-le < 2 Mo (arrondis à 1e-7°).
5. **Tests** (`packages/timing-core/test/*.test.ts` ou `src/**/*.test.ts`) — couverture **≥ 90 % lignes/fonctions/instructions, ≥ 85 % branches** (seuil déjà dans `jest.config.js`) :
   - géométrie (intersection, parallèles, extrémités, sens),
   - **précision** : sur trace simulée sans bruit à 25 Hz et 1 Hz, erreur de temps au tour < 1 ms (sans bruit) ; avec bruit 0,7 m à 25 Hz < 50 ms ; à 1 Hz avec 1,5 m < 250 ms,
   - secteurs, tour théorique, delta prédictif (≈ 0 en roulant exactement comme le meilleur tour), hystérésis, mauvais sens, trous GPS, fixes invalides, changement de semaine iTOW,
   - formatage (cas limites : null, négatif, 59.995 → arrondi, > 1 h),
   - performance : 30 min à 25 Hz (45 000 fixes) traités en < 1 s sur PC et mémoire bornée (la trace de référence du meilleur tour ne doit pas croître sans limite ; `getFixes()` peut garder les fixes, mais pas de structure quadratique).
6. `packages/timing-core/README.md` : API, algorithmes, précision mesurée (tableau issu des tests).

## Critères de fin
- Plus aucun `todo(` dans `packages/timing-core/src`.
- `npx jest -c packages/timing-core/jest.config.js --rootDir packages/timing-core` vert avec seuils de couverture atteints ; tsc et eslint sans erreur ni warning ; prettier OK.
- Fixtures commitées, README écrit, tout commité sur `rebuild-timing`.
