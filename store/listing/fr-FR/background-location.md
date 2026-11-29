# Déclaration : localisation en arrière-plan (Google Play)

## Quelle fonctionnalité utilise la localisation en arrière-plan ?

Le chronométrage d'une session de karting lancée par l'utilisateur. Quand le pilote verrouille l'écran ou change d'appli pendant une session, Chrono Karting continue de recevoir les positions GPS pour détecter chaque passage de la ligne d'arrivée et des secteurs, et calculer les temps au tour. Sans localisation en arrière-plan, les tours faits écran éteint seraient perdus.

## Pourquoi c'est indispensable au cœur de l'appli

Le chronométrage des tours est la fonction principale. Beaucoup de pilotes rangent le téléphone dans une poche ou un support où l'écran se verrouille, et écoutent les temps à l'oreillette (annonces vocales). Le chrono doit donc continuer sans écran actif.

## Quand et comment

- Option désactivée par défaut. Le pilote l'active lui-même (« Continuer écran éteint »), après un écran d'explication dans l'appli, avant la demande système.
- Uniquement entre « Démarrer » et la fin de la session ; un service de premier plan affiche une notification permanente pendant toute cette durée.
- Arrêt automatique en fin de session. Jamais de localisation en arrière-plan hors session, jamais au démarrage du téléphone.

## Données

Les positions sont enregistrées uniquement sur l'appareil, dans la session. Elles ne sont ni transmises, ni partagées, ni utilisées pour de la publicité.

## Vidéo (à tourner)

30 s au plus, en mode simulateur : écran d'explication → demande système « Toujours autoriser » → session en cours → verrouillage de l'écran avec la notification visible → déverrouillage, tours comptés → fin de session, notification disparue.
