# Brief — agent `hardware` (boîtier KartBox, protocole BLE, couche GPS de l'appli)

Worktree : `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-hardware` · branche `rebuild-hardware`.
Lis d'abord `.team/briefs/_common.md`.

## Rôle
Tout ce qui relie le capteur au moteur de chrono : firmware, protocole BLE versionné, client BLE de l'appli, GPS du téléphone, hub de localisation avec repli automatique, lecture de trace (simulateur).

## Périmètre
- Possède : `packages/kartbox-protocol/**`, `firmware/**`, `app/src/services/ble/**`, `app/src/services/gps/**`, i18n namespace `kartbox` (`app/src/i18n/locales/{fr,en}/kartbox.json`).
- Ne touche pas : écrans (`app/src/app`, `app/src/features`) — l'agent `app` construit l'UI d'appairage en consommant tes services ; tu peux livrer des **hooks** (`app/src/services/ble/hooks.ts`, `app/src/services/gps/hooks.ts`) pour lui simplifier la vie.

## À faire
### 1. `packages/kartbox-protocol`
- Implémenter tous les stubs (`decodePosition`, `encodePosition`, `decodeStatus`, `decodeInfo`, `decodeImu`, `encodeCommand`, `createSeqTracker`, `fromBase64`, `toBase64` — base64 maison, pas de `Buffer`).
- Spécification v0 (existante, cf. AUDIT § 4) et v1 (CONTRACTS.md § BLE) — tu peux affiner v1 tant que v0 reste identique octet pour octet et que les types TS ne changent pas de forme (champs optionnels OK).
- `README.md` complet : services, caractéristiques, tableaux octet par octet, exemples hexadécimaux, versionnement, procédure de détection v0/v1, compatibilité, DFU.
- Tests Jest : aller-retour encode/decode, vecteurs hexadécimaux fixes (identiques à ceux du firmware `ubx.h::packBle`), valeurs limites (lat/lon négatives, vitesse plafonnée, cap 359,99°, hAcc plafonnée), buffers trop courts, compteur qui reboucle. Couverture ≥ 90 %.

### 2. Firmware `firmware/KartBox_XIAO/`
- Passer au protocole v1 : caractéristique 0005 info (version firmware `1.0.0`, `hwRev`, features), 0006 IMU (LSM6DS3TR-C de la XIAO Sense via I²C interne : bibliothèque Seeed « LSM6DS3 » ; échantillonnage ≥ 104 Hz, moyenne par époque GPS, horodatée par l'iTOW de l'époque), commandes à opcode sur 0003 (v0 2 octets toujours acceptée).
- **DFU** : le bootloader Adafruit/Seeed nRF52 supporte la DFU OTA (service `BLEDfu` de Bluefruit) : ajoute `BLEDfu` et la commande `enterDfu`. Côté appli, la lib RN Nordic DFU (`react-native-nordic-dfu`, abandonnée depuis 2022) n'est **pas** installée : décide entre (a) implémentation maison du protocole Nordic Legacy DFU sur ble-plx si raisonnable, ou (b) mise à jour guidée : l'appli passe le boîtier en DFU puis explique l'usage de l'appli officielle « nRF Device Firmware Update » ou du glisser-déposer UF2 en USB. Documente dans DECISIONS.md et README.
- Garder : CFG-VALSET en RAM, 25 Hz, forçage du baudrate, MON-VER, charge 100 mA, batterie, LED, réglages LittleFS.
- Tests PC sans carte : `firmware/test/` avec un test g++ de `ubx.h` (parseur NAV-PVT sur trame réelle, `packBle` produisant les mêmes octets que les vecteurs TS). Si g++ n'est pas installé, écris quand même le test et un script `firmware/test/run.sh`, et note-le.
- `firmware/README.md` : câblage, programmation (Arduino IDE + `arduino-cli`), bibliothèques, LED, dépannage, mise à jour.

### 3. App — `app/src/services/ble/` (react-native-ble-plx 3.x, vérifie son API actuelle dans sa doc)
- `KartBoxClient` conforme au contrat : permissions Android 12+ (`BLUETOOTH_SCAN`/`CONNECT`, `neverForLocation`) et iOS (`NSBluetoothAlwaysUsageDescription`), scan filtré par service UUID, connexion, demande de MTU 247 et priorité de connexion haute sur Android, détection v0/v1, souscriptions, reconnexion automatique au boîtier mémorisé, état batterie, `setRate`, `setImu`.
- Config du plugin ble-plx dans `app.json` : **tu n'as pas le droit d'éditer app.json** (release) → écris le bloc exact attendu dans ton rapport (« Demandes ») et dans `app/src/services/ble/README.md`.
- Isolation : le code qui touche `react-native-ble-plx` est confiné dans un seul fichier (adaptateur) pour que le reste soit testable avec un faux adaptateur.

### 4. App — `app/src/services/gps/`
- `PhoneGpsProvider` (expo-location, précision max, `timeInterval` minimal, `distanceInterval: 0`; arrière-plan seulement pendant une session active via expo-task-manager + service de premier plan Android).
- `KartBoxGpsProvider` (via le client : iTOW → `createItowClock` de timing-core ; jamais l'heure de réception).
- `ReplayGpsProvider` (rejoue `GpsFix[]` à vitesse ×N, boucle optionnelle, horloge injectable pour les tests).
- `LocationHub` : priorité KartBox, **repli automatique** sur le téléphone après 2 s sans fix KartBox, retour au boîtier dès qu'il émet, horloge de session continue lors des bascules, calcul de `rateHz`, `quality` (good : hAcc ≤ 2 m et ≥ 10 Hz ou hAcc ≤ 5 m pour le téléphone… définis et documente des seuils), `lostFrames`.
- Hooks React : `useGpsStatus()`, `useKartBox()` (état de connexion, batterie, infos).
- Tests Jest (avec faux adaptateur BLE et fausse horloge) : repli et retour, continuité de l'horloge, perte de trames, replay.
- Si `createItowClock` de timing-core n'est pas encore implémenté dans ta branche, code contre sa signature et utilise dans tes tests une implémentation locale de test — l'agent `timing` le livre en parallèle.

### 5. i18n `kartbox`
Tous les textes d'appairage/états/erreurs/DFU que tes hooks exposent (clés), FR + EN.

## Critères de fin
- Aucun `todo(` dans `packages/kartbox-protocol/src` ; tests ≥ 90 % ; tsc/eslint/prettier OK sur le paquet et l'appli (`cd app && npx tsc --noEmit && npx expo lint --max-warnings 0 && npx jest`).
- Firmware v1 écrit + README firmware + README protocole.
- Services BLE/GPS/hub/replay + hooks + tests livrés. Tout commité sur `rebuild-hardware`.
