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

**Pas en mode simulateur** : le simulateur rejoue une trace enregistrée, sans demande de localisation, sans service de premier plan et sans notification ; il ne montrerait pas l'usage déclaré. Tourne-la avec le **GPS du téléphone**, sur un vrai appareil Android avec un build `preview` ou `production`, dehors (parking ou grand espace dégagé, à pied ou à vélo). 30 s au plus, sans montage trompeur, idéalement filmée par un second téléphone ou par l'enregistreur d'écran du système.

1. Préparation (hors vidéo) : désinstaller/réinstaller l'appli pour repartir des permissions par défaut ; source GPS = téléphone (pas de KartBox) ; créer à la main un petit circuit sur le parking (Circuits → nouveau → ligne d'arrivée posée sur la carte, ou « rouler un tour » en marchant une boucle).
2. Réglages → activer **« Continuer écran éteint »** : l'**écran d'explication** de l'appli s'affiche (pourquoi, seulement pendant une session, rien ne quitte le téléphone).
3. Demande système → **« Toujours autoriser »** (Android 11+ : l'appli renvoie vers la page des réglages de localisation, montrer le choix).
4. Accueil → **Démarrer** une session sur ce circuit : le chrono tourne.
5. **Verrouiller l'écran** et ouvrir le volet : la **notification du service de premier plan** de Chrono Karting est visible.
6. Marcher un tour pour franchir la ligne écran verrouillé, puis **revenir dans l'appli** : le tour fait écran éteint est compté.
7. **Arrêter** la session (appui long) : la notification disparaît.

Mettre la vidéo sur YouTube en « non répertoriée » et coller le lien dans le formulaire.
