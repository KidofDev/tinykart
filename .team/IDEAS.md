# Idées

| Idée | Statut | Note |
|---|---|---|
| Annonces vocales des temps au tour (oreillette) | à faire | existait dans la PWA, à porter |
| Mode coach : secteur où l'on perd le plus | à faire | |
| Résumé de fin de session automatique | à faire | |
| Widgets écran d'accueil | à évaluer | |
| Compatibilité RaceChrono DIY BLE | à évaluer | mentionné dans CLAUDE.md |
| Captures des stores générées par Maestro depuis le mode simulateur (FR/EN, barre d'état en mode démo) | faite (plan + procédure, flow à écrire par qa) | captures reproductibles à chaque version, sans donnée réelle |
| Script de vérification des longueurs des fiches stores | faite | `store/listing/make-short-fields.py` : évite un refus de Play Console/App Store Connect pour un champ trop long |
| Mode coach : secteur où l'on perd le plus (`sectorLosses`) | faite (moteur) | perte moyenne vs meilleur secteur sur les tours représentatifs ; UI côté app |
| Delta prédictif robuste à la trajectoire (projection sur la trace de référence) | faite | évite les faux deltas quand on prend une autre ligne |
| Circuit de démo fictif + simulateur déterministe avec vérité terrain | faite | sert au mode simulateur, aux tests E2E et à mesurer la précision |
| [design] Fond Live à teinte minimale dès qu'un delta existe (35 %) puis pleine couleur à ±1 s : le pilote lit la tendance en vision périphérique | faite | `LiveDisplay`, `deltaRangeMs` réglable |
| [design] `NumericText monospaceDigits` : chaque glyphe dans une cellule fixe, les chiffres ne tressautent jamais même si la police ignore `tabular-nums` | faite | |
| [design] Tableau de contrastes vérifié par test (casse la CI si un token passe sous AA) | faite | `__tests__/tokens.test.ts` |
| [design] Rampe de vitesse testée en vision daltonienne simulée | faite | |
