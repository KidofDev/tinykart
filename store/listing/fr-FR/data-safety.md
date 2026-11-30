# Google Play : Sécurité des données (réponses)

| Question                                                                                 | Réponse                                                                                                               |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Votre appli collecte-t-elle ou partage-t-elle des données utilisateur des types requis ? | **Non**                                                                                                               |
| Les données sont-elles chiffrées en transit ?                                            | Sans objet (aucune donnée transmise). Les tuiles de carte sont téléchargées en HTTPS.                                 |
| Proposez-vous un moyen de demander la suppression des données ?                          | Sans objet (aucune donnée collectée). L'utilisateur efface tout dans Réglages > Données, ou en désinstallant l'appli. |

Résultat sur la fiche : « Aucune donnée collectée » · « Aucune donnée partagée avec des tiers ».

## Justification (à garder en cas de contrôle)

- Positions, sessions, circuits, réglages : traités **uniquement sur l'appareil** (pour Google, collecter = transmettre hors de l'appareil).
- Partage et export : déclenchés par l'utilisateur vers l'appli de son choix (exclus de la notion de partage par Google).
- Localisation en arrière-plan (option « Continuer écran éteint », session active seulement), y compris la localisation basse précision qui maintient la liaison avec le boîtier KartBox : traitée sur l'appareil, non enregistrée, jamais transmise.
- Tuiles de carte : requête au fournisseur de cartes pour afficher une zone ; l'appli n'envoie ni position en direct, ni identifiant.
- Aucun SDK d'analytics, de publicité ou de rapport de plantage ; permission `AD_ID` bloquée ; sauvegarde cloud Android désactivée (`allowBackup: false`).

## Apple : confidentialité de l'app

« **Données non collectées** » (_Data Not Collected_). Même raisonnement : rien n'est transmis hors de l'appareil, en dehors du service en temps réel des tuiles de carte. Manifeste de confidentialité du binaire : `NSPrivacyTracking = false`, aucun type de donnée collecté.
