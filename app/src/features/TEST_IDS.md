# testID stables (Maestro)

Convention : `<écran>-<élément>`, kebab-case. `{id}` = identifiant de base (UUID), `{n}` = numéro de tour.
Ne pas renommer sans prévenir `qa`. Les chiffres clés ont un testID pour être lus par les flux.

Lien profond pour les tests : `chronokart://simulator?autostart=1&speed=4` (démarre une simulation ×4 sur
le circuit de démonstration, ouvre directement l'écran Live). Paramètre réservé aux captures des stores :
`&flashHoldMs=2500` garde le flash de tour visible 2,5 s (capture 02 « flash meilleur tour »).

**Options des `Segmented`** : chaque option a l'id `${testID}-${value}` (design), par ex. `settings-theme-dark`,
`settings-units-mph`, `simulator-speed-4`. Groupes utilisés : `settings-theme` (system/dark/light),
`settings-language` (system/fr/en), `settings-units` (kmh/mph), `settings-min-lap` (10000/15000/20000/30000),
`settings-max-acc` (10/15/25/50), `settings-delta-against` (record/session), `settings-source` (kartbox/phone),
`setup-weather` (none/dry/damp/wet), `editor-mode` (start/split), `editor-direction` (auto/pos/neg),
`kartbox-rate` (10/25), `simulator-speed` (1/2/4).

**Champs** (`TextField` / `NumberField` du design) : l'id est sur la saisie ; `NumberField` ajoute
`${testID}-inc` / `${testID}-dec` (boutons ±) quand il a un pas, et `${testID}-error` (hors bornes).

## Onglets

| testID                                                       | Élément           |
| ------------------------------------------------------------ | ----------------- |
| `tab-track` / `tab-sessions` / `tab-tracks` / `tab-settings` | Boutons d'onglets |

## Onboarding (`onboarding-screen`)

| testID                                           | Élément                                 |
| ------------------------------------------------ | --------------------------------------- |
| `onboarding-next`                                | Suivant / C'est parti (présentation)    |
| `onboarding-skip-intro`                          | Passer la présentation                  |
| `onboarding-source-kartbox` / `-phone` / `-skip` | Choix de la source                      |
| `onboarding-source-next`                         | Valider la source                       |
| `onboarding-location` (`-allow`, `-skip`)        | Explication localisation + boutons      |
| `onboarding-bluetooth` (`-allow`, `-skip`)       | Explication Bluetooth + boutons         |
| `onboarding-screen-off`                          | Interrupteur « Continuer écran éteint » |
| `onboarding-finish`                              | Terminer / Suivant                      |
| `onboarding-background` (`-allow`, `-skip`)      | Explication localisation arrière-plan   |
| `onboarding-note`                                | Message (permission refusée)            |

## Piste (accueil, `home-screen`)

| testID                                                                | Élément                              |
| --------------------------------------------------------------------- | ------------------------------------ |
| `home-start`                                                          | **Démarrer**                         |
| `home-track-auto`, `home-track-{id}`                                  | Choix du circuit                     |
| `home-source-card`, `home-signal`, `home-battery`, `home-low-battery` | Source GPS, signal, batterie KartBox |
| `home-pair-box`                                                       | Appairer un KartBox                  |
| `home-last-session`                                                   | Carte de la dernière session         |
| `home-simulator`                                                      | Ouvrir le simulateur                 |

## Live (`live-screen`)

| testID                                              | Élément                                                                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `live-display`                                      | Composant LiveDisplay (design) ; dedans : `live-clock`, `live-delta`, `live-last`, `live-best`, `live-predicted` |
| `live-delta-reference`                              | Référence du delta (« vs record » / « vs meilleur tour »)                                                        |
| `live-error`, `live-error-retry`, `live-error-quit` | Échec d'enregistrement (réessayer / quitter sans enregistrer) ou de démarrage (retour)                           |
| `live-theoretical`, `live-speed`                    | Tour théorique, vitesse                                                                                          |
| `live-banner`                                       | Bandeau d'état (recherche, « roule un tour », passe la ligne, signal faible)                                     |
| `live-stop`                                         | **Appui long 1,2 s** pour terminer (`longPressOn` dans Maestro)                                                  |
| `live-stop-hint`                                    | Rappel « maintiens pour terminer »                                                                               |
| `live-flash`                                        | Flash plein écran à chaque tour                                                                                  |

## Fin de session (`summary-screen`)

| testID                                                                           | Élément                                   |
| -------------------------------------------------------------------------------- | ----------------------------------------- |
| `summary-best-lap`, `summary-theoretical`, `summary-consistency`, `summary-laps` | Chiffres clés                             |
| `summary-record`, `summary-progression`, `summary-coach`                         | Record, progression, secteur où l'on perd |
| `summary-done`                                                                   | Terminer sans noter                       |

### Formulaire de réglages (`setup-form`, aussi dans le détail de session)

`setup-kart-none`, `setup-kart-{id}`, `setup-pressure-front`, `setup-pressure-rear`, `setup-compound`,
`setup-sprocket-front`, `setup-sprocket-rear`, `setup-weather`, `setup-air-temp`, `setup-track-temp`,
`setup-notes`, `setup-save`

## Sessions (`sessions-screen`)

| testID                                             | Élément             |
| -------------------------------------------------- | ------------------- |
| `sessions-filter-all`, `sessions-filter-{trackId}` | Filtres             |
| `sessions-card-{id}`                               | Carte de session    |
| `sessions-import`                                  | Importer un fichier |

## Détail de session (`session-detail-screen`)

| testID                                                                           | Élément                                                                                                                                                     |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `session-view`, `session-view-lap` / `-sectors` / `-map`                         | Vues du détail (Tour, Secteurs, Carte) ; carte et cercle d'adhérence ne sont rendus que sur leur vue                                                        |
| `session-more`                                                                   | Menu d'actions (feuille) : `session-export`, `session-rename`, `session-open-track` / `session-create-track`, `session-delete` n'y sont visibles qu'ouverte |
| `session-top-speed`, `session-sectors`                                           | Vitesse max, secteurs du tour sélectionné                                                                                                                   |
| `session-title`                                                                  | Titre                                                                                                                                                       |
| `session-best-lap`, `session-theoretical`, `session-consistency`, `session-laps` | Chiffres clés                                                                                                                                               |
| `session-lap-{n}`                                                                | Ligne de tour (sélectionne le tour)                                                                                                                         |
| `session-compare`                                                                | Comparer deux tours (action de l'en-tête « Tours », ≥ 2 tours)                                                                                              |
| `session-speed-chart`, `session-map`, `session-friction-circle`                  | Graphe vitesse, carte, cercle d'adhérence                                                                                                                   |
| `session-setup`                                                                  | Résumé des réglages                                                                                                                                         |
| `session-share`, `session-export`, `session-rename`, `session-delete`            | Actions                                                                                                                                                     |
| `session-open-track`, `session-create-track`                                     | Circuit                                                                                                                                                     |
| `session-export-csv` / `-gpx` / `-vbo` / `-json`                                 | Formats d'export (feuille)                                                                                                                                  |
| `session-rename-input`, `session-rename-save`                                    | Renommer (feuille)                                                                                                                                          |
| `share-sheet`, `share-card`, `share-image`                                       | Image de partage                                                                                                                                            |

## Comparaison (`compare-screen`)

`compare-ref-{n}`, `compare-cmp-{n}` (choix des tours), `compare-final-delta`, `compare-delta-chart`,
`compare-speed-chart`, `compare-map`

## Circuits (`tracks-screen`, `track-detail-screen`, `track-editor-screen`)

| testID                                                                                                                                    | Élément       |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `tracks-create`, `tracks-item-{id}`                                                                                                       | Créer, ouvrir |
| `track-map`, `track-record`, `track-progress-chart`, `track-session-{id}`, `track-edit`, `track-delete`                                   | Détail        |
| `editor-name`, `editor-mode`, `editor-instruction`, `editor-map`, `editor-undo`, `editor-clear-splits`, `editor-direction`, `editor-save` | Éditeur       |

## Réglages (`settings-screen`)

`settings-theme`, `settings-language`, `settings-units`, `settings-voice-enabled`, `settings-voice-lap`,
`settings-voice-delta`, `settings-voice-best`, `settings-voice-sectors`, `settings-voice-test`,
`settings-haptics`, `settings-min-lap`, `settings-max-acc`, `settings-delta-against`, `settings-source`, `settings-background`,
`settings-map-tiles`, `settings-kartbox`, `settings-karts`, `settings-backup`, `settings-import`,
`settings-erase`, `settings-about`

- Écran éteint : `background-permission-screen`, `background-permission-allow`, `background-permission-skip`
- Karts (`karts-screen`) : `karts-add`, `karts-item-{id}`, `karts-edit-{id}`, `karts-delete-{id}`, `karts-name`,
  `karts-chassis`, `karts-engine`, `karts-notes`, `karts-save`
- KartBox (`kartbox-screen`) : `kartbox-status`, `kartbox-state`, `kartbox-battery`, `kartbox-scan`,
  `kartbox-device-{id}` (bouton « Connecter »), `kartbox-rate`, `kartbox-gnss-gps|galileo|beidou|glonass`, `kartbox-imu`,
  `kartbox-firmware`, `kartbox-dfu`, `kartbox-disconnect`, `kartbox-factory-reset`, `kartbox-forget`
- À propos (`about-screen`) : `about-version`, `about-privacy`, `about-source`, `about-gallery` (dev)

## Simulateur (`simulator-screen`)

`simulator-trace-name`, `simulator-load`, `simulator-speed`, `simulator-start`

## Mission « improve » (ux) — ajouts et changements

| testID                                                                                                                                        | Élément                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `home-greeting`, `home-status`                                                                                                                | Salutation, ligne d'état GPS / KartBox                                                                                                                             |
| `home-track-picker`, `home-track-sheet`, `home-track-create`                                                                                  | Ligne « Circuit : … » et feuille de choix (`home-track-auto` / `home-track-{id}` sont dans la feuille)                                                             |
| `home-first-run`                                                                                                                              | Carte « Essaie le simulateur » (aucune session) ; son bouton garde `home-simulator`                                                                                |
| `home-track-record`                                                                                                                           | Record sur le circuit de la dernière session                                                                                                                       |
| `start-location`, `start-location-allow`, `start-location-skip`                                                                               | Explication localisation avant Démarrer (2e tap)                                                                                                                   |
| `tip-{id}`, `tip-{id}-close`                                                                                                                  | Aides contextuelles (`home-start`, `session-lap`, `editor-line`, `sessions-filters`, `live-stop`)                                                                  |
| `sessions-skeleton`, `sessions-empty`, `sessions-empty-simulator`, `sessions-empty-import`, `sessions-filters`                                | Sessions : chargement, état vide, filtres ; `sessions-import` est maintenant un bouton icône en haut                                                               |
| `summary-skeleton`, `summary-open-analysis`, `summary-setup-toggle`                                                                           | Fin de session : chargement, **Voir l'analyse** (remplace `setup-save` dans le flux), réglages repliés (enregistrés automatiquement, plus de `setup-save` ici)     |
| `session-detail-skeleton`, `session-actions`, `session-analysis`, `session-lap-prev`, `session-lap-next`, `session-lap-current`               | Détail : chargement, barre Partager / Exporter / Renommer en haut (ids `session-share`, `session-export`, `session-rename` inchangés), navigation entre tours      |
| `tracks-skeleton`, `tracks-empty`, `tracks-empty-ride`                                                                                        | Circuits : chargement, état vide ; `tracks-create` existe dans les deux états                                                                                      |
| `track-detail-skeleton`, `karts-skeleton`                                                                                                     | Chargements                                                                                                                                                        |
| `settings-profile`, `profile-sheet`, `profile-first-name`, `profile-level-{level}`, `profile-kart-{type}`, `profile-category`, `profile-save` | Profil pilote                                                                                                                                                      |
| `settings-replay-onboarding`, `settings-tips`, `settings-tips-reset`                                                                          | Aide : revoir la présentation, aides contextuelles                                                                                                                 |
| `settings-advanced`, `settings-advanced-panel`                                                                                                | Groupe « Avancé » replié (`settings-min-lap`, `settings-max-acc`, `settings-delta-against`, `settings-source`, `settings-map-tiles` n'existent qu'une fois déplié) |
| `kartbox-advanced`, `kartbox-advanced-panel`, `kartbox-update-hint`, `kartbox-versions`                                                       | KartBox : réglages techniques repliés                                                                                                                              |
| `toast`, `toast-action`                                                                                                                       | Toast « Annuler » après une suppression (design)                                                                                                                   |
