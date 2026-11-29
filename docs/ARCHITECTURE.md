# Architecture (résumé public)

Chrono Karting est un monorepo npm (workspaces) : une appli Expo et deux paquets TypeScript purs. La version détaillée, tenue par le lead du projet, est dans [`.team/ARCHITECTURE.md`](../.team/ARCHITECTURE.md) ; les contrats entre modules dans [`.team/CONTRACTS.md`](../.team/CONTRACTS.md).

## Pile technique

| Besoin              | Choix                                                                 |
| ------------------- | --------------------------------------------------------------------- |
| Appli               | Expo SDK 58, React Native 0.88 (New Architecture), React 19, TS strict |
| Navigation          | expo-router (routes typées)                                           |
| Bluetooth           | react-native-ble-plx                                                  |
| GPS du téléphone    | expo-location (+ expo-task-manager pendant une session écran éteint)  |
| Stockage            | expo-sqlite (migrations par `PRAGMA user_version`)                    |
| Carte               | MapLibre, tuiles libres sans clé d'API                                |
| Graphes             | Skia + Reanimated                                                     |
| Langues             | i18next, français et anglais                                          |
| Tests               | Jest (paquets et appli), Maestro (E2E Android)                        |
| Builds              | EAS Build (cloud), CI GitHub Actions                                  |

## Flux d'une session

```
KartBox (BLE 25 Hz) ─┐                          ┌─► moteur de chrono ─► état live ─► écran Live
Téléphone (1-10 Hz) ─┼─► LocationHub ─► GpsFix ─┼─► base SQLite (par lots, chaque seconde)
Simulateur (replay) ─┘   (repli automatique)    └─► indicateur de qualité du signal
```

- Le moteur de chrono (`packages/timing-core`) ne connaît ni React ni le Bluetooth : il reçoit des positions horodatées et rend des tours, des secteurs et le delta. Il est testé seul.
- Avec le boîtier, l'heure de chaque position vient de l'horloge GPS (`iTOW`), pas de l'heure de réception : la latence Bluetooth n'affecte pas les temps.
- Le passage de la ligne est interpolé entre deux positions, au centième.

## Données et vie privée

Tout est stocké sur l'appareil. Aucun serveur, aucun compte, aucune mesure d'audience. Seules sorties réseau : les tuiles de la carte, quand une carte est affichée. Détails : [privacy.md](privacy.md).

## Matériel

Boîtier KartBox : Seeed XIAO nRF52840 Sense + u-blox NEO-M9N. Firmware dans `firmware/KartBox_XIAO/`, protocole Bluetooth (rétrocompatible avec les boîtiers v0) dans `packages/kartbox-protocol/`.
