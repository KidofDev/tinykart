# KartBox — contexte du projet (reprise dans Claude Code)

## Objectif
Chrono GPS de karting à bas coût, **alternative à la RaceBox** (Mini ~199 $, Micro ~129 $), avec des performances équivalentes : GPS 25 Hz multi-constellations, Bluetooth LE, batterie rechargeable en USB-C, capteur de mouvement, compatible applis tierces à terme.

## Matériel retenu (commandé)
- **Seeed XIAO nRF52840 Sense** : BLE 5, capteur LSM6DS3TR-C, chargeur BQ25101 (50/100 mA), 2 Mo de flash QSPI, USB-C.
- **Carte u-blox NEO-M9N** (AliExpress, ZSTing GNSS Store, ~23 €) + antenne céramique active en U.FL. 25 Hz avec 4 constellations.
- À acheter : LiPo 1S 800-1100 mAh protégée, aimants, insert 1/4"-20.
- Câblage : NEO TX → D7, NEO RX ← D6, VCC → 3V3, GND. Batterie sur BAT+/BAT− sous la XIAO.

## Organisation du dépôt
- `main` : l'appli publiée sur GitHub Pages (https://kidofdev.github.io/tinykart/).
- `kartbox` : tout le projet (appli + `firmware/` + ce fichier). Fusionner dans `main` pour publier une nouvelle version de l'appli (penser à changer VERSION dans sw.js).

## État actuel
- `firmware/KartBox_XIAO/` : programme principal (cœur Arduino « Seeed nRF52 Boards », non-mbed, Bluefruit).
  - Configure le GPS en UBX par CFG-VALSET (RAM) ; NAV-PVT par défaut à 25 Hz, masque 0xF.
  - Force la vitesse série à 115200 en essayant toutes les vitesses.
  - Lit UBX-MON-VER pour repérer une fausse puce.
  - Charge à 100 mA (P0.13 = broche 22 à LOW).
  - Batterie lue sur P0.31 (broche 32) avec P0.14 (broche 14) **toujours à LOW** ; état de charge sur P0.17 (broche 23).
  - Réglages stockés en LittleFS.
  - **Compilé uniquement sur des bibliothèques simulées, jamais testé sur une vraie carte.**
- `firmware/KartBox_ESP32/` : ancienne version ESP32-C3 + M10 (sans batterie).
- `firmware/*/ubx.h` : encodeur et analyseur UBX sans dépendance (testé sur PC avec g++).
- Appli PWA **à la racine du dépôt** (index.html autonome, manifest.webmanifest, sw.js, icônes) : publiée par GitHub Pages depuis `main`.
  - Chrono GPS : ligne d'arrivée placée à pied (2 points) ou en roulant, avance/retard en direct, voix, CSV.
  - Web Bluetooth vers le boîtier ; temps calculés sur l'iTOW du GPS (pas sur l'heure de réception).
  - Mode simulation intégré.
  - Testée de bout en bout avec un faux boîtier à 25 Hz : erreur de 0,01 à 0,06 s par tour.

## Protocole BLE (service 8f1e0001-6b5d-4c2e-9a1f-4b6172744278)
- `0002` notification, 20 octets petit-boutiste : iTOW u32, lat i32 ×1e7, lon i32 ×1e7, vitesse u16 cm/s, cap u16 0,01°, précision u8 dm, satellites u8, fixType|gnssFixOK<<4 u8, compteur u8.
- `0003` écriture `[Hz, masque]` : GPS 1, Galileo 2, BeiDou 4, GLONASS 8.
- `0004` notification `[batterie %, en charge, mV u16]` toutes les 5 s. Service batterie 0x180F également.

## Décisions prises
- Pas de nom ni d'usurpation « RaceBox » ; viser plutôt la compatibilité avec le protocole DIY de RaceChrono.
- Charge par l'USB-C de la XIAO (100 mA, recharge la nuit) plutôt qu'un module TP4056.
- PWA d'abord, appli native ensuite (Flutter envisagé pour avoir Android et iOS ; Safari n'a pas Web Bluetooth).

## Prochaines étapes possibles
1. Premier test réel de la XIAO + NEO-M9N (moniteur série, MON-VER, 25 Hz, batterie).
2. Capteur de mouvement LSM6DS3 dans le paquet BLE, et enregistrement en flash (version autonome type Mini S).
3. Boîtier à imprimer en 3D (Elegoo Centauri Carbon 2, ASA/PETG) : antenne dans le couvercle, aimants, insert 1/4", joint, prise USB-C.
4. Appli Flutter (Android + iOS), compatibilité RaceChrono DIY BLE.
5. Pour la vente : CE/RED, transport des LiPo, DEEE.

## Préférences
- Réponses et interface en français.

## Équipe d'agents
Au démarrage, si `.team/PROGRESS.md` montre une mission non terminée, applique le skill `team-resume` sans rien demander.
