# Déclaration : localisation en arrière-plan (Google Play)

## Quelle fonctionnalité utilise la localisation en arrière-plan ?

Une seule fonctionnalité : le **chronométrage d'une session de karting lancée par l'utilisateur**, quand l'écran est verrouillé ou que l'appli passe en arrière-plan. Selon la source GPS choisie, cela prend deux formes :

1. **GPS du téléphone** (localisation précise, plusieurs mises à jour par seconde) : l'appli continue de recevoir les positions pour détecter chaque passage de la ligne d'arrivée et des secteurs, et calculer les temps au tour. Sans cela, les tours faits écran éteint seraient perdus.
2. **Boîtier GPS KartBox en Bluetooth** : les positions de chrono viennent du boîtier. L'appli démarre en plus une **localisation basse précision (environ une mise à jour par minute)**. Elle porte le **service de premier plan** (type localisation) qui garde la session et la liaison Bluetooth avec le boîtier actives écran verrouillé, et elle permet le **repli** : si le boîtier décroche (batterie, distance, perte de liaison), l'appli bascule automatiquement sur le GPS du téléphone en pleine précision pour ne pas perdre les tours, puis revient au boîtier dès qu'il se reconnecte.

## Pourquoi c'est indispensable au cœur de l'appli

Le chronométrage des tours est la fonction principale. Beaucoup de pilotes rangent le téléphone dans une poche ou un support où l'écran se verrouille, et écoutent les temps à l'oreillette (annonces vocales). Le chrono doit donc continuer sans écran actif, que la source soit le téléphone ou le boîtier ; avec le boîtier, la bascule automatique sur le GPS du téléphone évite de perdre une session si la liaison Bluetooth est interrompue.

## Quand et comment

- **Option désactivée par défaut.** Le pilote l'active lui-même (« Continuer écran éteint »), après un écran d'explication dans l'appli, avant la demande système. Option coupée : aucune localisation en arrière-plan, quelle que soit la source.
- **Uniquement pendant une session active**, entre « Démarrer » et la fin de la session ; un service de premier plan affiche une notification permanente pendant toute cette durée, avec le téléphone comme avec le boîtier.
- Arrêt automatique en fin de session. Jamais de localisation en arrière-plan hors session, jamais au démarrage du téléphone.

## Données

Les positions sont enregistrées uniquement sur l'appareil, dans la session. Avec le boîtier, les positions basse précision du téléphone ne servent qu'à maintenir le service et ne sont pas enregistrées ; en cas de repli, c'est le GPS du téléphone en pleine précision qui alimente la session, jusqu'au retour du boîtier. Rien n'est transmis, partagé ou utilisé pour de la publicité.

## Vidéo (à tourner)

**Pas en mode simulateur** : le simulateur rejoue une trace enregistrée, sans demande de localisation, sans service de premier plan et sans notification ; il ne montrerait pas l'usage déclaré. Tourne-la sur un vrai appareil Android avec un build `preview` ou `production`, dehors (parking ou grand espace dégagé, à pied ou à vélo). Courte (30 s environ par partie), sans montage trompeur, idéalement filmée par un second téléphone ou par l'enregistreur d'écran du système.

### Partie 1 : GPS du téléphone

1. Préparation (hors vidéo) : désinstaller/réinstaller l'appli pour repartir des permissions par défaut ; source GPS = téléphone ; créer à la main un petit circuit sur le parking (Circuits → nouveau → ligne d'arrivée posée sur la carte, ou « rouler un tour » en marchant une boucle).
2. Réglages → activer **« Continuer écran éteint »** : l'**écran d'explication** de l'appli s'affiche (pourquoi, seulement pendant une session, rien ne quitte le téléphone).
3. Demande système → **« Toujours autoriser »** (Android 11+ : l'appli renvoie vers la page des réglages de localisation, montrer le choix).
4. Accueil → **Démarrer** une session sur ce circuit : le chrono tourne.
5. **Verrouiller l'écran** et ouvrir le volet : la **notification du service de premier plan** de Chrono Karting est visible.
6. Marcher un tour pour franchir la ligne écran verrouillé, puis **revenir dans l'appli** : le tour fait écran éteint est compté.
7. **Arrêter** la session (appui long) : la notification disparaît.

### Partie 2 : boîtier KartBox (si un boîtier est disponible)

1. Boîtier allumé dehors et appairé (Réglages → Boîtier KartBox), « Continuer écran éteint » toujours activé.
2. **Démarrer** une session : l'indicateur de source montre le boîtier.
3. **Verrouiller l'écran** : la même notification du service est visible ; marcher un tour.
4. **Éteindre le boîtier** (ou s'en éloigner), revenir dans l'appli : la source est passée sur le GPS du téléphone et les tours continuent d'être comptés.
5. **Arrêter** la session : la notification disparaît.

Sans boîtier au moment du tournage, filmer la partie 1 seulement et l'indiquer dans le formulaire : « Avec le boîtier Bluetooth KartBox, la même option et la même notification s'appliquent ; la localisation passe en basse précision et sert à maintenir la session et au repli automatique sur le GPS du téléphone. »

Mettre la vidéo sur YouTube en « non répertoriée » et coller le lien dans le formulaire.
