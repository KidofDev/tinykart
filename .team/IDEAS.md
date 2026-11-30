# Idées

| Idée | Statut | Note |
|---|---|---|
| Annonces vocales des temps au tour (oreillette) | faite | `features/live/announcer.ts`, réglage Voix |
| Mode coach : secteur où l'on perd le plus | faite | voir `sectorLosses` + écran de résumé |
| Résumé de fin de session automatique | faite | `features/sessions/SummaryScreen.tsx`, ouvert à l'arrêt du Live |
| Widgets écran d'accueil | rejetée (v1) | extensions natives (WidgetKit / Glance) hors Expo géré, gain faible pour un usage en piste ; à reconsidérer en v1.x |
| Compatibilité RaceChrono DIY BLE | reportée | demande un second service GATT dans le firmware, sans test matériel possible ici ; voir l'idée [hardware] ci-dessous |
| Captures des stores générées par Maestro depuis le mode simulateur (FR/EN, barre d'état en mode démo) | faite (plan + procédure, flow à écrire par qa) | captures reproductibles à chaque version, sans donnée réelle |
| Script de vérification des longueurs des fiches stores | faite | `store/listing/make-short-fields.py` : évite un refus de Play Console/App Store Connect pour un champ trop long |
| Mode coach : secteur où l'on perd le plus (`sectorLosses`) | faite (moteur) | perte moyenne vs meilleur secteur sur les tours représentatifs ; UI côté app |
| Delta prédictif robuste à la trajectoire (projection sur la trace de référence) | faite | évite les faux deltas quand on prend une autre ligne |
| Circuit de démo fictif + simulateur déterministe avec vérité terrain | faite | sert au mode simulateur, aux tests E2E et à mesurer la précision |
| [design] Fond Live à teinte minimale dès qu'un delta existe (35 %) puis pleine couleur à ±1 s : le pilote lit la tendance en vision périphérique | faite | `LiveDisplay`, `deltaRangeMs` réglable |
| [design] `NumericText monospaceDigits` : chaque glyphe dans une cellule fixe, les chiffres ne tressautent jamais même si la police ignore `tabular-nums` | faite | |
| [design] Tableau de contrastes vérifié par test (casse la CI si un token passe sous AA) | faite | `__tests__/tokens.test.ts` |
| [design] Rampe de vitesse testée en vision daltonienne simulée | faite | |
| [hardware] Secours chaud du GPS téléphone pendant 30 s après le retour du boîtier : une deuxième coupure BLE ne laisse pas de trou | faite | `LocationHub` (`phoneHoldMs`) |
| [hardware] Alerte batterie boîtier avec hystérésis (≤ 15 % / levée > 25 % ou en charge) : pas de clignotement d'alerte | faite | `KartBoxClient.snapshot.lowBattery` |
| [hardware] `fallbackCount` dans le snapshot du hub : l'analyse de session peut signaler « 3 coupures boîtier » au pilote | faite | `HubSnapshot.fallbackCount` |
| [hardware] DFU OTA intégrée (Legacy DFU sur ble-plx) | rejetée pour l'instant | risque de briquer sans banc de test ; parcours guidé à la place |
| [hardware] Profil « DIY BLE » RaceChrono en parallèle du service KartBox | à étudier | permettrait d'utiliser le boîtier avec d'autres applis sans toucher au protocole |
| [app] Coach de fin de session : « c'est dans le secteur N que tu perds le plus (x s/tour) » via `sectorLosses` | faite | `features/sessions/SummaryScreen.tsx` |
| [app] Créer un circuit depuis la trace d'une session déjà roulée, qui est alors rechronométrée | faite | `features/tracks/retime.ts`, éditeur `?sessionId=` |
| [app] Flash violet plein écran + vibration « succès » au meilleur tour, annonce vocale « meilleur tour » pour l'oreillette | faite | `features/live/` |
| [app] Bandeau Live « signal GPS faible » quand la qualité tombe à poor/none (temps possiblement imprécis) | faite | `LiveScreen` |
| [app] Annonce vocale de l'écart à chaque secteur (désactivée par défaut, trop bavarde pour la plupart) | faite | réglage Voix → secteurs |
| [app] Mode « tour fantôme » en direct (delta vs un tour d'une session précédente choisie) | faite en partie | le moteur accepte une référence externe (`setReferenceLap`) : delta Live contre le record personnel (réglage `deltaAgainst`) ; choix d'un tour arbitraire reporté |
| [onboarding] Récapitulatif final dont chaque ligne rouvre l'étape correspondante (modifier sans tout refaire) | faite | `features/onboarding/steps/DoneStep.tsx` |
| [onboarding] Appairage KartBox en 5 jalons cochés (allumer, approcher, détecté, connecté, batterie), boîtiers triés par signal, cause + solution à chaque échec | faite | `KartBoxPairingGuide.tsx`, `pairing.ts` (réducteur pur) |
| [onboarding] Recherche de circuit insensible aux accents et à la casse dans l'étape Circuit | faite | `trackDetect.ts` |
| [ux] Accueil : record du circuit choisi dans la ligne « Circuit », carte « Ton record à X » qui ouvre la session record | faite | motive sans ajouter d'écran |
| [ux] Sessions : état vide filtré (« Aucune session sur ce circuit » + « Voir toutes les sessions ») | faite | évite le message de premier lancement quand un filtre est actif |
- [motion] Poignée de `Sheet` : glisser vers le bas pour fermer — faite (geste attendu sur mobile, retour élastique sinon).
- [motion] Haptique distincte pour un tour plus lent (motif « avertissement ») — faite : le pilote sent la tendance sans regarder.
